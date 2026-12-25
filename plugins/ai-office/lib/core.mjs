// 사무실의 공용 규칙: 이벤트 → 지금 상태.
// Node(러너, 서버)와 Claude Code 패널이 같은 파일을 쓴다. 외부 모듈을 쓰지 않는다.
//
// 이벤트 한 줄의 모양 (docs/DESIGN.md 4장)
//   { v:1, id, at, type, room, from, to?, thread?, job?, text?, kind?, data? }
//   type: message | status | job | session
// message가 단톡방의 말풍선에 해당한다. 화면은 이 기록을 그리기만 한다.

export const EVENT_VERSION = 1
const STALE_MS = 12 * 60 * 1000
const KEEP_MESSAGES = 400

export function normalizePath(path) {
  let out = String(path).replace(/\\/g, '/').replace(/\/+$/, '')
  if (/^[A-Za-z]:/.test(out)) out = out[0].toLowerCase() + out.slice(1)
  return out || '/'
}

// 가장 가까운 .git이 있는 폴더를 프로젝트로 본다. 없으면 시작한 폴더.
export async function findRoot(cwd, exists) {
  const start = normalizePath(cwd)
  let dir = start
  for (let i = 0; i < 40; i++) {
    if (await exists(dir === '/' ? '/.git' : `${dir}/.git`)) return dir
    const up = dir.slice(0, dir.lastIndexOf('/'))
    if (!up || up === dir || /^[a-z]:$/.test(up)) break
    dir = up
  }
  return start
}

// 폴더 경로로 정해지는 프로젝트 번호. 같은 경로면 어디서 계산해도 같다.
export function projectKey(root) {
  const path = normalizePath(root)
  let a = 0x811c9dc5
  let b = 0x1000193
  for (let i = 0; i < path.length; i++) {
    const code = path.charCodeAt(i)
    a = Math.imul(a ^ code, 0x01000193) >>> 0
    b = Math.imul(b ^ (code + i), 0x5bd1e995) >>> 0
  }
  const name = path.split('/').pop().replace(/[^A-Za-z0-9_-]+/g, '').slice(0, 24) || 'project'
  return `${name}-${a.toString(16).padStart(8, '0')}${b.toString(16).padStart(8, '0')}`
}

export function isProjectKey(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,24}-[0-9a-f]{16}$/.test(value)
}

export function parseEvents(text) {
  const out = []
  for (const line of String(text).split('\n')) {
    if (!line.startsWith('{')) continue
    try {
      const event = JSON.parse(line)
      if (event.v === EVENT_VERSION && event.type) out.push(event)
    } catch {
      // 쓰는 도중에 읽힌 마지막 줄은 다음에 다시 읽힌다.
    }
  }
  return out
}

export function reduce(events, config, now = Date.now()) {
  const people = new Map()
  for (const one of config.employees) {
    people.set(one.id, {
      ...one,
      engineLabel: engineLabel(config, one.engine),
      status: 'idle', activity: '', since: 0, updated: 0, job: null, standIn: null, chat: null, isGuest: false,
    })
  }
  const jobs = new Map()
  const messages = []
  let captainSession = null

  for (const event of events) {
    if (event.type === 'message') {
      messages.push(event)
    } else if (event.type === 'session') {
      captainSession = event.data?.state === 'end' ? null : { id: event.data?.sessionId ?? null, at: event.at }
      if (event.data?.state === 'end') {
        for (const [id, one] of people) {
          if (one.isGuest) people.delete(id)
          else if (one.kind !== 'external') Object.assign(one, { status: 'idle', activity: '', job: null })
        }
      }
    } else if (event.type === 'status') {
      const one = people.get(event.from) ?? guest(people, event)
      if (!one) continue
      const status = event.data?.status ?? 'idle'
      // 채팅 답장은 하던 일을 가리지 않는다. 일이 없을 때만 답장 쓰는 모습을 보인다.
      if (event.data?.isChat) {
        one.chat = status === 'idle' ? null : event.room
        if (one.status !== 'idle' && !one.isOnlyChat) continue
        one.isOnlyChat = status !== 'idle'
        if (status !== 'idle' && one.status === 'idle') one.since = event.at
        Object.assign(one, { status, updated: event.at, activity: status === 'idle' ? '' : event.text, standIn: event.data.standIn ?? null })
        continue
      }
      one.isOnlyChat = false
      if (status !== 'idle' && one.status === 'idle') one.since = event.at
      one.status = status
      one.updated = event.at
      one.activity = status === 'idle' ? '' : event.text ?? one.activity
      one.job = status === 'idle' ? null : event.job ?? one.job
      one.standIn = status === 'idle' ? null : event.data?.standIn ?? one.standIn
      if (event.data?.engine && one.engine === 'cross') one.engineLabel = engineLabel(config, event.data.engine)
      if (status === 'idle' && one.engine === 'cross') one.engineLabel = engineLabel(config, 'cross')
      if (one.isGuest && status === 'idle') people.delete(event.from)
      // 대장이 일을 마치면 Claude 직원도 자리를 비운다. 뒤에서 계속 일하는 직원은 다음 행동 때 다시 나타난다.
      if (one.kind === 'captain' && status === 'idle') {
        for (const [id, other] of people) {
          if (other.isGuest) people.delete(id)
          else if (other.kind === 'subagent') Object.assign(other, { status: 'idle', activity: '', job: null })
        }
      }
    } else if (event.type === 'job') {
      jobs.set(event.job, { ...jobs.get(event.job), id: event.job, by: event.from, at: event.at, ...event.data })
    }
  }

  for (const [id, one] of people) {
    if (one.status !== 'idle' && now - one.updated > STALE_MS) {
      if (one.isGuest) people.delete(id)
      else Object.assign(one, { status: 'idle', activity: '', job: null, standIn: null, chat: null })
    }
  }

  const list = [...people.values()]
  return {
    employees: list,
    working: list.filter(one => one.status !== 'idle').length,
    jobs: [...jobs.values()].slice(-40),
    messages: messages.slice(-KEEP_MESSAGES),
    captainSession,
    stats: tally([...jobs.values()]),
  }
}

function guest(people, event) {
  if (!String(event.from).startsWith('guest:') || event.data?.status === 'idle') return null
  const one = {
    id: event.from, name: event.data?.name ?? '초빙 전문가', engine: 'claude', engineLabel: 'Claude',
    kind: 'subagent', room: 'plan', mode: 'read', strength: '초빙 전문가',
    status: 'idle', activity: '', since: 0, updated: 0, job: null, standIn: null, isGuest: true,
  }
  people.set(event.from, one)
  return one
}

export function engineLabel(config, engine) {
  if (engine === 'cross') return '교차 검토'
  return config.engines[engine]?.label ?? engine
}

// 배정 기준으로 쓰는 실적. 대타가 한 일은 원래 담당의 실적에 넣지 않는다.
export function tally(jobs) {
  const out = {}
  for (const job of jobs) {
    if (!job.engine || job.kind === 'review') continue
    const row = (out[job.engine] ??= { done: 0, failed: 0, passed: 0, rejected: 0, applied: 0, undone: 0, ms: 0 })
    if (job.state === 'failed') row.failed += 1
    else if (job.state !== 'running') {
      row.done += 1
      row.ms += job.ms ?? 0
    }
    if (job.verdict === 'pass') row.passed += 1
    if (job.verdict === 'fix') row.rejected += 1
    if (job.state === 'applied') row.applied += 1
    if (job.state === 'undone') row.undone += 1
  }
  return out
}

export function fileName(path) {
  return String(path ?? '').split(/[\\/]/).pop() ?? ''
}

export function clip(text, max) {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

// Claude Code 도구 이름을 화면에 쓸 말로 바꾼다.
export function describeTool(tool, input = {}) {
  const file = fileName(input.file_path ?? input.notebook_path ?? input.path)
  switch (tool) {
    case 'Read': return `${file || '파일'} 읽는 중`
    case 'Edit':
    case 'MultiEdit':
    case 'NotebookEdit': return `${file || '파일'} 고치는 중`
    case 'Write': return `${file || '파일'} 쓰는 중`
    case 'Grep':
    case 'Glob': return '코드 찾는 중'
    case 'WebSearch': return '웹 검색 중'
    case 'WebFetch': return '웹 문서 읽는 중'
    case 'Bash':
    case 'PowerShell': return describeCommand(input)
    case 'Agent':
    case 'Task': return '일 맡기는 중'
    case 'AskUserQuestion': return '대표에게 묻는 중'
    case 'TodoWrite':
    case 'TaskCreate':
    case 'TaskUpdate': return '할 일 정리 중'
    case 'Skill': return '매뉴얼 보는 중'
    default: return '작업 중'
  }
}

function describeCommand({ command = '', description = '' }) {
  if (/[가-힣]/.test(description)) return clip(description, 28)
  const office = command.match(/office\.mjs\s+(\w+)/)?.[1]
  if (office) return { run: '직원에게 맡기는 중', apply: '원본에 반영하는 중', undo: '반영 되돌리는 중', show: '결과 검토 중' }[office] ?? '사무실 확인 중'
  if (/\b(test|vitest|jest|pytest|playwright)\b/.test(command)) return '테스트 중'
  if (/\b(build|tsc|lint|typecheck)\b/.test(command)) return '빌드와 검사 중'
  if (/^\s*git\b/.test(command)) return '변경 내역 확인 중'
  return '명령 실행 중'
}

export function duration(ms) {
  const sec = Math.max(0, Math.floor(ms / 1000))
  const min = Math.floor(sec / 60)
  return min > 0 ? `${min}분 ${sec % 60}초` : `${sec}초`
}
