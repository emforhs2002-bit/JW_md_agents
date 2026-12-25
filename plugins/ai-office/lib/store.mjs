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
import { randomBytes } from 'node:crypto'
import {
  appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { EVENT_VERSION, findRoot, isProjectKey, normalizePath, parseEvents, projectKey, reduce } from './core.mjs'
import { mergeConfig } from './roster.mjs'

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
  return mergeConfig(readJson(join(officeHome(), 'config.json')), root ? readJson(join(root, '.ai-office.json')) : null)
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

// 지금 처리 중인 대표의 지시. 뒤따르는 배정과 보고를 이 지시로 묶는다.
export function currentThread(project) {
  const last = readEvents(project).findLast(one => one.type === 'message' && one.kind === 'order' && one.from === 'boss')
  return last ? last.thread ?? last.id : null
}

export function readState(project) {
  return reduce(readEvents(project), loadConfig(project.root))
}

export function eventsVersion(project) {
  try {
    const stat = statSync(eventsPath(project))
    return `${stat.size}-${stat.mtimeMs}`
  } catch {
    return '0'
  }
}

// 기록이 커지면 최근 것만 남긴다. 일하는 중인 직원이 없을 때(세션 시작)만 부른다.
export function rotateEvents(project) {
  const path = eventsPath(project)
  if (!existsSync(path) || statSync(path).size < ROTATE_BYTES) return
  const lines = readFileSync(path, 'utf8').trimEnd().split('\n').slice(-ROTATE_KEEP)
  const temp = `${path}.tmp`
  writeFileSync(temp, `${lines.join('\n')}\n`, { mode: 0o600 })
  renameSync(temp, path)
}

// 화면에서 온 지시를 대장의 접수함에 넣는다. 실행 중인 Claude Code가 가져간다.
export function dropOrder(project, { text, to = 'captain' }) {
  const order = { id: newId('o'), at: Date.now(), room: 'main', from: 'boss', to, text }
  say(project, 'boss', to, text, { kind: 'order', thread: order.id })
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
