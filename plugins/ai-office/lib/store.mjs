// ~/.ai-office 아래의 기록 보관소. 프로젝트 폴더에는 아무것도 남기지 않는다.
//
//   ~/.ai-office/
//     office.mjs            어느 터미널에서나 쓰는 실행 파일 (세션 시작 때 갱신)
//     config.json           개인 설정 (선택)
//     projects/<번호>/
//       project.json        프로젝트 이름과 경로
//       events.jsonl        메시지와 상태 기록
//       inbox/*.json        화면에서 보낸 지시 (대장이 가져가면 사라짐)
//       jobs/<일감>/        지시서, 보고, 변경분
//       usage.json          오늘 AI를 부른 횟수
//     departments/<부서>/   추가한 부서 (department.json 과 직원 지침)
import { randomBytes } from 'node:crypto'
import {
  appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, statSync, writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { EVENT_VERSION, findRoot, isProjectKey, normalizePath, parseEvents, projectKey, reduce } from './core.mjs'
import { chatRooms, departmentLayer, mergeConfig } from './roster.mjs'

const ROTATE_BYTES = 512 * 1024
const ROTATE_KEEP = 600

export function officeHome() {
  return process.env.AI_OFFICE_HOME || join(homedir(), '.ai-office')
}

export function newId(prefix = 'e') {
  return `${prefix}${Date.now().toString(36)}${randomBytes(3).toString('hex')}`
}

export function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw new Error(`${path} 파일을 읽을 수 없습니다: ${error.message}`)
  }
}

export function writeJson(path, value) {
  const temp = `${path}.${process.pid}.tmp`
  writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 })
  renameSync(temp, path)
}

export async function openProject(cwd, { create = false } = {}) {
  const real = existsSync(cwd) ? realpathSync(cwd) : cwd
  const root = await findRoot(real, path => existsSync(path))
  const key = projectKey(root)
  const project = projectAt(key, root)
  if (create && !project.exists) {
    mkdirSync(join(project.dir, 'inbox'), { recursive: true, mode: 0o700 })
    mkdirSync(join(project.dir, 'jobs'), { recursive: true, mode: 0o700 })
    writeJson(join(project.dir, 'project.json'), { name: root.split('/').pop() || root, root, createdAt: Date.now() })
  }
  return project
}

export function projectByKey(key) {
  if (!isProjectKey(key)) return null
  const info = readJson(join(officeHome(), 'projects', key, 'project.json'))
  return info ? { ...projectAt(key, info.root), name: info.name } : null
}

function projectAt(key, root) {
  const dir = join(officeHome(), 'projects', key)
  return { key, root: normalizePath(root), name: root.split('/').pop() || root, dir, exists: existsSync(join(dir, 'project.json')) }
}

export function loadConfig(root) {
  return mergeConfig(...departmentFolders().map(folder => departmentLayer(readJson(join(folder, 'department.json')), folder)),
    readJson(join(officeHome(), 'config.json')), root ? readJson(join(root, '.ai-office.json')) : null)
}

export const departmentsHome = () => join(officeHome(), 'departments')

export const departmentsVersion = () => departmentFolders().map(folder => folder.split(/[\\/]/).pop()).join()

function departmentFolders() {
  if (!existsSync(departmentsHome())) return []
  return readdirSync(departmentsHome()).filter(name => !name.startsWith('.')).sort().map(name => join(departmentsHome(), name)).filter(folder => existsSync(join(folder, 'department.json')))
}

const eventsPath = project => join(project.dir, 'events.jsonl')

export function appendEvent(project, event) {
  const full = { v: EVENT_VERSION, id: newId(), at: Date.now(), room: 'main', ...event }
  appendFileSync(eventsPath(project), `${JSON.stringify(full)}\n`, { mode: 0o600 })
  return full
}

export function say(project, from, to, text, extra = {}) {
  return appendEvent(project, { type: 'message', from, to, text, ...extra })
}

export function setStatus(project, from, status, text, extra = {}) {
  const { data, ...rest } = extra
  return appendEvent(project, { type: 'status', from, text, ...rest, data: { status, ...data } })
}

export function readEvents(project) {
  try {
    return parseEvents(readFileSync(eventsPath(project), 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

// 대장이 지금 처리 중인 지시. 뒤따르는 배정과 보고를 이 지시와 그 방으로 묶는다.
// 대장이 지시를 집어 들면 훅이 order 기록을 남긴다. 없으면 가장 최근 지시로 본다.
export function currentOrder(project) {
  const events = readEvents(project)
  const last = events.findLast(one => one.type === 'order') ?? events.findLast(one => one.type === 'message' && one.kind === 'order')
  return last ? { thread: last.thread ?? last.id, room: last.room ?? 'main' } : null
}

export function roomOfThread(project, thread) {
  return thread ? readEvents(project).find(one => one.thread === thread || one.id === thread)?.room ?? null : null
}

export function readState(project) {
  const config = loadConfig(project.root)
  return { ...reduce(readEvents(project), config), departments: config.departments, rooms: chatRooms(config), usage: readUsage(project), dailyLimit: config.chat.dailyLimit }
}

const today = () => new Date().toLocaleDateString('sv-SE')
const usagePath = project => join(project.dir, 'usage.json')

export function readUsage(project) {
  const saved = readJson(usagePath(project))
  return saved?.date === today() ? saved.counts : {}
}

export function countCall(project, engine) {
  const counts = readUsage(project)
  writeJson(usagePath(project), { date: today(), counts: { ...counts, [engine]: (counts[engine] ?? 0) + 1 } })
}

// 패널이 5초마다 남기는 출근 표시로, 지시를 받을 Claude Code가 켜져 있는지 본다.
export function captainAlive(project, now = Date.now()) {
  const beat = readJson(join(project.dir, 'captain.json'))
  return Boolean(beat && now - beat.at < 20_000)
}

export function eventsVersion(project) {
  try {
    const stat = statSync(eventsPath(project))
    return `${stat.size}-${stat.mtimeMs}`
  } catch {
    return '0'
  }
}

// 기록이 커지면 오래된 상태 기록부터 지운다. 대화는 더 오래 남긴다. 세션을 시작할 때만 부른다.
export function rotateEvents(project) {
  const path = eventsPath(project)
  if (!existsSync(path) || statSync(path).size < ROTATE_BYTES) return
  const all = readFileSync(path, 'utf8').trimEnd().split('\n')
  const talk = new Set(all.filter(line => /"type":"(message|order)"/.test(line)).slice(-ROTATE_KEEP))
  const lines = all.filter((line, index) => index >= all.length - ROTATE_KEEP || talk.has(line))
  const temp = `${path}.tmp`
  writeFileSync(temp, `${lines.join('\n')}\n`, { mode: 0o600 })
  renameSync(temp, path)
}

// 지시를 대장의 접수함에 넣는다. 실행 중인 Claude Code가 가져간다.
// from이 boss가 아니면 직원의 제안이다. 대표가 한 말(asked)과 직원의 답(reply)을 함께 넘겨 대장이 판단하게 한다.
export function dropOrder(project, { text, to = 'captain', from = 'boss', room = 'main', thread, asked, reply, isQuiet = false }) {
  const id = newId('o')
  const order = { id, at: Date.now(), room, from, to, text, thread: thread ?? id, ...(asked ? { asked, reply } : {}) }
  if (!isQuiet) say(project, from, to, text, { kind: 'order', thread: order.thread, room })
  writeJson(join(project.dir, 'inbox', `${order.id}.json`), order)
  return order
}

export const jobDir = (project, id) => join(project.dir, 'jobs', id)

export function readJob(project, id) {
  if (!/^j[0-9a-z]{6,24}$/.test(String(id))) throw new Error(`일감 번호가 올바르지 않습니다: ${id}`)
  const job = readJson(join(jobDir(project, id), 'job.json'))
  if (!job) throw new Error(`일감을 찾지 못했습니다: ${id}`)
  return job
}

export function saveJob(project, job) {
  mkdirSync(jobDir(project, job.id), { recursive: true, mode: 0o700 })
  writeJson(join(jobDir(project, job.id), 'job.json'), job)
  const { id, by, brief, ...data } = job
  appendEvent(project, { type: 'job', from: by, job: id, thread: job.thread, data })
  return job
}
