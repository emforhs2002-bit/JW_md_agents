#!/usr/bin/env node
// AI 오피스 실행 명령. 대장(Claude Code)과 사람이 함께 쓴다.
import { spawn, spawnSync } from 'node:child_process'
import { cpSync, existsSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { delimiter, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { removeAvatar, setAvatar } from '../lib/avatars.mjs'
import { clip, duration, engineLabel } from '../lib/core.mjs'
import { childEnv, command, resolveEngine } from '../lib/engines.mjs'
import { applyJob, cancelJob, runJob, saveReport, undoJob, VERDICT } from '../lib/runner.mjs'
import { postChat, stopChat } from '../lib/chat.mjs'
import { addDepartment, listAdded, listCatalog, removeDepartment } from '../lib/departments.mjs'
import { officeUrl, serverFile, startServer } from '../lib/server.mjs'
import { captainAlive, currentOrder, dropOrder, jobDir, loadConfig, openProject, readEvents, readJob, readJson, readState, say, setStatus } from '../lib/store.mjs'
import { checkTone, compareFacts, describeTone } from '../lib/tone.mjs'

// Windows에서는 Claude를 켠 뒤 설치한 AI CLI가 PATH에 아직 없다. 기본 설치 위치를 뒤에 더한다.
if (process.platform === 'win32') {
  const { APPDATA, LOCALAPPDATA, USERPROFILE } = process.env
  const usual = [dirname(process.execPath), APPDATA && join(APPDATA, 'npm'), LOCALAPPDATA && join(LOCALAPPDATA, 'agy', 'bin'), LOCALAPPDATA && join(LOCALAPPDATA, 'Programs', 'muse'), USERPROFILE && join(USERPROFILE, '.local', 'bin')]
  process.env.PATH = [process.env.PATH, ...usual].filter(Boolean).join(delimiter)
}

const HELP = `AI 오피스

  open                     브라우저 사무실 열기
  doctor                   AI별 설치와 로그인 상태 확인
  status                   지금 누가 무엇을 하는지 보기
  stats                    AI별 실적 (배정 기준)
  tell "내용"              실행 중인 대장에게 지시 보내기
  chat "내용" [--room 방]  단톡방에 말 걸기 (멈추기: chat --stop)
  company <폴더>           마케팅 회사 폴더 새로 만들기
  dept                     부서 목록 (추가: dept add <부서나 폴더>, 없애기: dept remove <부서>)
  tone <파일> [--before <고치기 전 파일>]   비문, 번역투, 되풀이되는 말투, 달라진 숫자 찾기
  avatar <직원> <그림> [--pose working|idle]   직원 그림 넣기 (빼기: --remove)

대장이 쓰는 명령
  run --as <직원> --title "제목" [--files a,b] [--on <일감>] [--engine <AI>] [--no-fallback]
                           지시서는 표준 입력이나 --brief 로 넘긴다
  show <일감> [--diff]     보고서나 변경분 보기
  apply <일감> [--skip-review "이유"]   변경을 원본에 반영
  save <일감> <경로.md> [--skip-review "이유"]   조사 보고서를 파일로 저장
  undo <일감>              반영 되돌리기
  cancel <일감>            하던 일 멈추기
  say "내용"               대장이 대표에게 남기는 말
  clean                    끝난 지 14일 지난 일감 기록 지우기
`

const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    as: { type: 'string' }, title: { type: 'string' }, brief: { type: 'string' }, files: { type: 'string' },
    on: { type: 'string' }, engine: { type: 'string' }, thread: { type: 'string' }, 'no-fallback': { type: 'boolean' },
    'skip-review': { type: 'string' }, diff: { type: 'boolean' }, port: { type: 'string' }, 'no-browser': { type: 'boolean' },
    help: { type: 'boolean', short: 'h' }, pose: { type: 'string' }, remove: { type: 'boolean' },
    room: { type: 'string' }, detach: { type: 'boolean' }, stop: { type: 'boolean' }, working: { type: 'boolean' }, before: { type: 'string' },
  },
})
const [action, ...rest] = positionals

const actions = {
  async run(project) {
    const brief = flags.brief ?? (process.stdin.isTTY ? '' : readFileSync(0, 'utf8'))
    const { job, text, skipped, missing } = await runJob(project, {
      as: flags.as, title: flags.title, brief, on: flags.on, engine: flags.engine, thread: flags.thread,
      files: flags.files?.split(',').map(one => one.trim()).filter(Boolean), noFallback: flags['no-fallback'],
    })
    const config = loadConfig(project.root)
    print(`일감 ${job.id} · ${engineLabel(config, job.engine)} · ${stateName(job)} · ${duration(job.ms)}`)
    if (job.standIn) print(`대타: ${engineLabel(config, job.standIn.for)} 대신 ${engineLabel(config, job.engine)}가 함. 이유: ${job.standIn.reason}`)
    if (job.isSameEngine) print('주의: 다른 AI가 없어 작성자와 같은 AI가 새 대화에서 리뷰했습니다. 교차 검토가 아닙니다.')
    if (job.error) print(`오류: ${job.error}`)
    if (skipped.length) print(`비밀값으로 보여 넘기지 않은 파일: ${skipped.slice(0, 8).join(', ')}${skipped.length > 8 ? ` 외 ${skipped.length - 8}개` : ''}`)
    if (missing.length) print(`--files 중 아직 없는 파일: ${missing.join(', ')}`)
    if (job.files) print(job.files.length ? `바뀐 파일:\n${fileList(job.files)}` : '바뀐 파일 없음')
    if (job.verdict) print(`판정: ${VERDICT[job.verdict]}`)
    if (text) print(`\n--- 보고 ---\n${text.length > 14_000 ? `${text.slice(0, 14_000)}\n… (전체: show ${job.id})` : text}`)
    if (job.state !== 'done') process.exitCode = 1
  },

  async apply(project) {
    const job = applyJob(project, rest[0], { skipReview: flags['skip-review'] })
    print(`원본에 반영했습니다.\n${fileList(job.files)}\n되돌리기: undo ${job.id}`)
  },

  async save(project) {
    saveReport(project, rest[0], rest[1], { skipReview: flags['skip-review'] })
    print(`${rest[1]} 에 저장했습니다.`)
  },

  async company() {
    if (!rest[0]) throw new Error('만들 폴더 이름을 적어 주세요. 예: company 내회사')
    const target = resolve(rest[0])
    if (existsSync(target) && readdirSync(target).length) throw new Error(`이미 내용이 있는 폴더입니다: ${target}`)
    cpSync(join(dirname(dirname(fileURLToPath(import.meta.url))), 'templates', 'company'), target, { recursive: true })
    renameSync(join(target, 'gitignore'), join(target, '.gitignore'))
    const git = spawnSync('git', ['init', '-q'], { cwd: target, windowsHide: true })
    if (git.status !== 0) throw new Error('폴더는 만들었지만 git init 에 실패했습니다. git을 설치한 뒤 그 폴더에서 실행해 주세요.')
    if (!listAdded().some(one => one.id === 'tone')) addDepartment('tone')
    print(`회사 폴더를 만들고 문장 검수부를 추가했습니다: ${target}\n먼저 회사/브랜드.md 와 회사/목표.md 를 채우세요. Claude Code에 "빈칸을 물어보며 채워 줘"라고 해도 됩니다.`)
  },

  async avatar(project) {
    const id = rest[0]
    const people = loadConfig(project.root).employees
    if (id !== 'boss' && !people.some(one => one.id === id)) throw new Error(`직원 번호를 적어 주세요: boss, ${people.map(one => one.id).join(', ')}`)
    if (flags.remove) {
      removeAvatar(id, flags.pose)
      return print('그림을 뺐습니다.')
    }
    if (!rest[1]) throw new Error('그림 파일을 적어 주세요.')
    setAvatar(id, rest[1], flags.pose)
    print('그림을 넣었습니다. 열려 있는 브라우저 사무실에 바로 보입니다.')
  },

  async undo(project) {
    undoJob(project, rest[0])
    print('반영하기 전으로 되돌렸습니다.')
  },

  async cancel(project) {
    print(`'${cancelJob(project, rest[0]).title}' 작업을 멈췄습니다.`)
  },

  async show(project) {
    const job = readJob(project, rest[0])
    const path = join(jobDir(project, job.id), flags.diff ? 'patch.diff' : 'report.md')
    print(existsSync(path) ? readFileSync(path, 'utf8') : job.error ?? '내용이 없습니다.')
  },

  async say(project) {
    if (!rest.length) throw new Error('할 말을 적어 주세요.')
    // 대장이 말을 전하는 직원(relay)의 이름으로 남긴다. 다른 직원의 말은 지어낼 수 없다.
    const who = flags.as ? loadConfig(project.root).employees.find(one => one.id === flags.as && one.relay) : null
    if (flags.as && !who) throw new Error(`대장이 말을 전하는 직원이 아닙니다: ${flags.as}`)
    if (flags.working) return void setStatus(project, who?.id ?? 'captain', 'working', rest.join(' '))
    if (who) setStatus(project, who.id, 'idle', '')
    say(project, who?.id ?? 'captain', 'boss', rest.join(' '), { kind: 'report', ...currentOrder(project), ...(flags.thread ? { thread: flags.thread } : {}) })
  },

  async tell(project) {
    if (!rest.length) throw new Error('지시 내용을 적어 주세요.')
    dropOrder(project, { text: rest.join(' ') })
    print(captainAlive(project) ? '대장에게 전달했습니다.' : '접수함에 넣었습니다. 이 프로젝트에서 Claude Code를 켜고 /office 를 입력하면 시작합니다.')
  },

  async chat(project) {
    const room = flags.room ?? 'main'
    if (flags.stop) return stopChat(project, room)
    const text = rest.join(' ')
    // 패널은 오래 기다릴 수 없으므로 따로 떼어 놓고 돌린다.
    if (flags.detach) {
      spawn(process.execPath, [fileURLToPath(import.meta.url), 'chat', '--room', room, '--', text], { cwd: process.cwd(), detached: true, stdio: 'ignore', windowsHide: true }).unref()
      return
    }
    const { message, done } = postChat(project, { text, room })
    await done
    const names = new Map([['office', '알림'], ...loadConfig(project.root).employees.map(one => [one.id, one.name])])
    for (const one of readEvents(project)) {
      if (one.type === 'message' && one.at >= message.at && one.id !== message.id && one.room === room) print(`${names.get(one.from) ?? one.from}: ${one.text}${one.data?.order ? `\n  → 대장에게: ${one.data.order}` : ''}\n`)
    }
  },

  async dept() {
    const [what = 'list', which] = rest
    if (what === 'add') {
      const dept = addDepartment(which ?? '')
      return print(`부서를 추가했습니다: ${dept.name}. 직원: ${dept.employees.map(one => one.name).join(', ')}${dept.employees.some(one => one.gate) ? `\n이제 ${dept.employees.filter(one => one.gate).flatMap(one => one.gate).join(', ')} 의 파일은 이 부서의 검수를 통과해야 반영됩니다.` : ''}`)
    }
    if (what === 'remove') return print(`부서를 없앴습니다: ${removeDepartment(which ?? '').name}`)
    if (what !== 'list') throw new Error('dept 다음에는 list, add, remove 중 하나를 적어 주세요.')
    const show = one => `  ${one.id}  ${one.name}: ${one.employees.map(person => person.name).join(', ')}`
    const added = listAdded()
    const ready = listCatalog().filter(one => !one.isAdded)
    print(`추가한 부서\n${added.map(show).join('\n') || '  없음'}\n\n바로 추가할 수 있는 부서\n${ready.map(show).join('\n') || '  없음'}`)
  },

  async tone() {
    if (!rest[0]) throw new Error('점검할 파일을 적어 주세요.')
    const text = readFileSync(rest[0], 'utf8')
    print(describeTone(checkTone(text), flags.before ? compareFacts(readFileSync(flags.before, 'utf8'), text) : null))
  },

  async status(project) {
    const state = readState(project)
    print(`${project.name}: 직원 ${state.employees.length}명, 일하는 중 ${state.working}명`)
    for (const one of state.employees) {
      const label = `${one.name} (${one.standIn ?? one.engineLabel})`
      print(`  ${one.status === 'idle' ? '쉬는 중 ' : '일하는 중'}  ${label}${one.activity ? `  ${one.activity}` : ''}`)
    }
    const waiting = state.jobs.filter(job => job.state === 'done' && job.files?.length)
    if (waiting.length) print(`\n반영 전 일감:\n${waiting.map(job => `  ${job.id}  ${job.title}  (${job.verdict ? VERDICT[job.verdict] : '리뷰 전'})`).join('\n')}`)
  },

  async stats(project) {
    const config = loadConfig(project.root)
    const rows = Object.entries(readState(project).stats)
    if (!rows.length) return print('아직 실적이 없습니다. roster의 기본 강점대로 배정하세요.')
    for (const [engine, row] of rows) {
      const time = row.done ? duration(row.ms / row.done) : '-'
      print(`${engineLabel(config, engine)}: 완료 ${row.done}, 실패 ${row.failed}, 리뷰 통과 ${row.passed}, 수정 필요 ${row.rejected}, 반영 ${row.applied}, 되돌림 ${row.undone}, 평균 ${time}`)
    }
  },

  async doctor(project) {
    const config = loadConfig(project.root)
    print(`비용 기준: ${config.billing === 'subscription' ? '구독 로그인만 사용 (API 키 환경변수는 빼고 실행)' : 'API 키 허용'}\n`)
    for (const id of Object.keys(config.engines)) {
      const people = config.employees.filter(one => one.engine === id && one.kind === 'external').map(one => one.name)
      if (!people.length && id !== config.fallback) continue
      const { adapter, settings, path } = resolveEngine(config, id)
      const who = `${engineLabel(config, id)}${people.length ? ` (${people.join(', ')})` : ' (대타)'}`
      if (!path) {
        print(`[설치 필요] ${who}\n    ${adapter.install}\n    그다음 로그인: ${adapter.login}`)
        continue
      }
      if (id === 'claude' || !adapter.check) {
        print(`[설치됨] ${who}`)
        continue
      }
      const run = command(path, adapter.check)
      const out = spawnSync(run.file, run.args, { encoding: 'utf8', timeout: 25_000, env: childEnv(config, adapter), windowsHide: true, ...run.options })
      const said = clip(`${out.stdout ?? ''} ${out.stderr ?? ''}`.replace(/\x1b\[[0-9;]*m/g, ''), 140)
      if (id === 'pickle') print(`[설치됨] ${who} · ${settings.model}\n    로그인 목록: ${said}`)
      else if (out.status === 0) print(`[준비됨] ${who}${said ? `\n    ${said}` : ''}`)
      else print(`[로그인 필요] ${who}\n    ${adapter.login}\n    ${said}`)
      if (id === 'gpt' && /api key/i.test(said) && out.status === 0) print('    주의: API 키로 로그인돼 있어 크레딧이 나갑니다. codex logout 뒤 codex login 으로 ChatGPT 계정을 고르세요.')
    }
  },

  async serve() {
    const port = Number(flags.port ?? 4777)
    let info
    try {
      info = await startServer({ port })
    } catch (error) {
      if (error.code !== 'EADDRINUSE') throw error
      info = await startServer({ port: 0 })
    }
    print(`AI 오피스 화면 서버: 127.0.0.1:${info.port}`)
    // 답장을 쓰던 AI가 먼저 멈출 틈을 준 뒤 끝낸다.
    for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => setTimeout(() => process.exit(0), 300))
  },

  async open(project) {
    let info = await liveServer()
    if (!info) {
      spawn(process.execPath, [fileURLToPath(import.meta.url), 'serve', ...(flags.port ? ['--port', flags.port] : [])], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
      for (let i = 0; i < 40 && !info; i++) {
        await new Promise(resolve => setTimeout(resolve, 150))
        info = await liveServer()
      }
      if (!info) throw new Error('화면 서버가 켜지지 않았습니다. office.mjs serve 로 오류를 확인해 주세요.')
    }
    const url = officeUrl(info, project)
    print(url)
    if (!flags['no-browser']) openBrowser(url)
  },

  async clean(project) {
    const dir = join(project.dir, 'jobs')
    const old = Date.now() - 14 * 24 * 60 * 60 * 1000
    let count = 0
    for (const id of existsSync(dir) ? readdirSync(dir) : []) {
      const job = readJson(join(dir, id, 'job.json'))
      if (!job || job.state === 'running' || job.startedAt > old) continue
      rmSync(join(dir, id), { recursive: true })
      count += 1
    }
    print(`일감 기록 ${count}개를 지웠습니다.`)
  },
}

function print(text) {
  process.stdout.write(`${text}\n`)
}

const STATES = { done: '완료', failed: '실패', cancelled: '중단', running: '진행 중', applied: '반영됨', undone: '되돌림', replaced: '대체됨' }
const stateName = job => STATES[job.state] ?? job.state
const fileList = files => files.map(one => `  ${one.path}  +${one.added} -${one.removed}`).join('\n')

async function liveServer() {
  const info = readJson(serverFile())
  if (!info) return null
  try {
    const res = await fetch(`http://127.0.0.1:${info.port}/api/ping`, { headers: { Authorization: `Bearer ${info.token}` }, signal: AbortSignal.timeout(1500) })
    return res.ok ? info : null
  } catch {
    return null
  }
}

function openBrowser(url) {
  const [file, args] = process.platform === 'darwin' ? ['open', [url]]
    : process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
      : ['xdg-open', [url]]
  const child = spawn(file, args, { detached: true, stdio: 'ignore' })
  child.on('error', () => {})
  child.unref()
}

// `status | head`처럼 받는 쪽이 먼저 닫아도 오류를 내지 않는다.
process.stdout.on('error', error => { if (error.code !== 'EPIPE') throw error })

if (!action || flags.help || !Object.hasOwn(actions, action)) {
  print(HELP)
  if (action && !flags.help) process.exitCode = 2
} else {
  try {
    await actions[action](await openProject(process.cwd(), { create: true }))
  } catch (error) {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
  }
}
