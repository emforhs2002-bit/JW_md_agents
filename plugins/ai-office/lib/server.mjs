// 브라우저 사무실 화면. 이 컴퓨터에서만 열리고(127.0.0.1), 주소에 든 열쇠가 있어야 읽고 쓸 수 있다.
// 지시를 받으면 실행 중인 Claude Code로 들어가므로 다른 웹사이트의 요청은 모두 거절한다.
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { listAvatars, readAvatar } from './avatars.mjs'
import { cancelJob } from './runner.mjs'
import { dropOrder, eventsVersion, jobDir, officeHome, projectByKey, readJob, readJson, readState, writeJson } from './store.mjs'

const WEB = join(dirname(dirname(fileURLToPath(import.meta.url))), 'web')
const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
}
const HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data: blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
}
const MAX_ORDER = 8000

export const serverFile = () => join(officeHome(), 'server.json')

export function startServer({ port = 4777 } = {}) {
  mkdirSync(officeHome(), { recursive: true, mode: 0o700 })
  const token = readJson(serverFile())?.token ?? randomBytes(24).toString('hex')
  const server = createServer((req, res) => {
    handle(req, res, token, server.address().port).catch(error => send(res, 400, { error: error.message }))
  })
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => {
      const info = { port: server.address().port, token, pid: process.pid }
      writeJson(serverFile(), info)
      resolve({ server, ...info })
    })
  })
}

export const officeUrl = ({ port, token }, project) => `http://127.0.0.1:${port}/#k=${token}&p=${project.key}`

async function handle(req, res, token, port) {
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`]
  if (!hosts.includes(req.headers.host)) return send(res, 403, { error: '허용되지 않은 주소입니다.' })
  if (req.headers.origin && !hosts.some(host => req.headers.origin === `http://${host}`)) {
    return send(res, 403, { error: '다른 사이트에서 온 요청입니다.' })
  }
  const url = new URL(req.url, `http://${hosts[0]}`)

  const file = FILES[url.pathname]
  if (file && req.method === 'GET') {
    res.writeHead(200, { ...HEADERS, 'Content-Type': file[1] })
    return res.end(readFileSync(join(WEB, file[0])))
  }
  if (!url.pathname.startsWith('/api/')) return send(res, 404, { error: '없는 주소입니다.' })
  if (!sameToken(req.headers.authorization, `Bearer ${token}`)) return send(res, 401, { error: '열쇠가 맞지 않습니다. office open 으로 다시 열어 주세요.' })

  if (url.pathname === '/api/ping') return send(res, 200, { ok: true })
  const project = projectByKey(url.searchParams.get('p'))
  if (!project) return send(res, 404, { error: '프로젝트를 찾지 못했습니다.' })

  if (req.method === 'GET' && url.pathname === '/api/state') {
    const pending = existsSync(join(project.dir, 'inbox')) ? readdirSync(join(project.dir, 'inbox')).filter(name => name.endsWith('.json')).length : 0
    const captain = captainAlive(project)
    const avatars = listAvatars()
    const version = `${eventsVersion(project)}-${pending}-${captain}-${Math.floor(Date.now() / 60_000)}-${JSON.stringify(avatars).length}-${Math.max(0, ...Object.values(avatars).flatMap(one => Object.values(one).map(Number)))}`
    if (url.searchParams.get('since') === version) return send(res, 200, { version })
    return send(res, 200, { version, now: Date.now(), project: { name: project.name, root: project.root }, pending, captain, avatars, state: readState(project) })
  }
  if (req.method === 'GET' && url.pathname === '/api/avatar') {
    const found = readAvatar(url.searchParams.get('id'), url.searchParams.get('pose'))
    if (!found) return send(res, 404, { error: '그림이 없습니다.' })
    res.writeHead(200, { ...HEADERS, 'Content-Type': found.type })
    return res.end(found.data)
  }
  if (req.method === 'GET' && url.pathname === '/api/job') {
    const job = readJob(project, url.searchParams.get('id'))
    const read = name => {
      const path = join(jobDir(project, job.id), name)
      return existsSync(path) ? readFileSync(path, 'utf8').slice(0, 200_000) : ''
    }
    return send(res, 200, { job, brief: read('brief.md'), report: read('report.md'), diff: read('patch.diff') })
  }
  if (req.method === 'POST' && url.pathname === '/api/order') {
    const body = await readBody(req)
    const text = typeof body.text === 'string' ? body.text.trim() : ''
    if (!text) throw new Error('지시 내용을 적어 주세요.')
    if (text.length > MAX_ORDER) throw new Error(`지시는 ${MAX_ORDER}자까지 보낼 수 있습니다.`)
    const to = readState(project).employees.some(one => one.id === body.to) ? body.to : 'captain'
    return send(res, 200, { id: dropOrder(project, { text, to }).id })
  }
  if (req.method === 'POST' && url.pathname === '/api/cancel') {
    const body = await readBody(req)
    cancelJob(project, body.id)
    return send(res, 200, { ok: true })
  }
  return send(res, 404, { error: '없는 주소입니다.' })
}

// 패널이 5초마다 남기는 출근 표시로, 지시를 받을 Claude Code가 켜져 있는지 본다.
export function captainAlive(project, now = Date.now()) {
  const beat = readJson(join(project.dir, 'captain.json'))
  return Boolean(beat && now - beat.at < 20_000)
}

function sameToken(given = '', expected) {
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

async function readBody(req) {
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new Error('JSON만 받습니다.')
  let raw = ''
  for await (const chunk of req) {
    raw += chunk
    if (raw.length > 64_000) throw new Error('내용이 너무 깁니다.')
  }
  return JSON.parse(raw)
}

function send(res, status, body) {
  if (res.headersSent) return
  res.writeHead(status, { ...HEADERS, 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(body))
}
