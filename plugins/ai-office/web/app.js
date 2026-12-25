// 사무실 화면. 서버가 주는 상태를 그리기만 하고, 스스로 판단하지 않는다.
const params = new URLSearchParams(location.hash.slice(1))
const KEY = params.get('k')
const PROJECT = params.get('p')
const $ = id => document.getElementById(id)
const SVG = 'http://www.w3.org/2000/svg'

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') node.className = value
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
    else node.setAttribute(key, value)
  }
  node.append(...children)
  return node
}
function svg(tag, props = {}, ...children) {
  const node = document.createElementNS(SVG, tag)
  for (const [key, value] of Object.entries(props)) node.setAttribute(key, value)
  node.append(...children)
  return node
}

// ── 사무실 그리기 ─────────────────────────────────────
// 바닥은 16×17칸. x는 오른쪽 아래, y는 왼쪽 아래로 뻗는다.
const W = 16, D = 17, T = 41
const VIEW = [W * T + D * T + 40, 845]
const CORNER = D * T + 20
const at = (x, y, z = 0) => [CORNER + (x - y) * T, 132 + (x + y) * T / 2 - z]
// 뒷벽 모서리에서 잰 화면 거리로 정하는 편이 쉬운 자리를 칸 좌표로 바꾼다
const px = (left, top) => [(left / T + (top - 132) / (T / 2)) / 2, ((top - 132) / (T / 2) - left / T) / 2]
const poly = (points, cls) => svg('polygon', { points: points.map(p => p.map(n => n.toFixed(1)).join()).join(' '), class: cls })

function box(x, y, w, d, h, material, z = 0) {
  return svg('g', { class: material },
    poly([at(x, y + d, z + h), at(x + w, y + d, z + h), at(x + w, y + d, z), at(x, y + d, z)], 'left-face'),
    poly([at(x + w, y, z + h), at(x + w, y + d, z + h), at(x + w, y + d, z), at(x + w, y, z)], 'right-face'),
    poly([at(x, y, z + h), at(x + w, y, z + h), at(x + w, y + d, z + h), at(x, y + d, z + h)], 'top-face'))
}
const rug = (x, y, w, d, name) => poly([at(x, y), at(x + w, y), at(x + w, y + d), at(x, y + d)], `rug-${name}`)

function plant(x, y) {
  const [cx, cy] = at(x + 0.3, y + 0.3, 26)
  const leaf = (dx, dy, rx, ry, turn, cls) => svg('ellipse', { cx: cx + dx, cy: cy + dy, rx, ry, transform: `rotate(${turn} ${cx + dx} ${cy + dy})`, class: `leaf ${cls}` })
  return svg('g', {}, box(x, y, 0.6, 0.6, 22, 'pot'), leaf(-11, -12, 8, 18, -32, 'back'), leaf(11, -12, 8, 18, 32, 'back'), leaf(0, -20, 9, 22, 0, ''))
}

// 책상과 모니터. 화면 불빛은 그 자리 직원이 일할 때 켜진다.
function desk(x, y, seat, w = 1.7) {
  const mx = x + w / 2 - 0.5
  const screen = poly([at(mx + 0.08, y + 0.37, 58), at(mx + 0.92, y + 0.37, 58), at(mx + 0.92, y + 0.37, 36), at(mx + 0.08, y + 0.37, 36)], 'screen')
  screen.dataset.seat = seat
  return svg('g', {}, box(x + 0.1, y + 0.1, 0.15, 0.9, 28, 'dark'), box(x + w - 0.25, y + 0.1, 0.15, 0.9, 28, 'dark'), box(x, y, w, 1.1, 5, 'wood', 26),
    box(mx, y + 0.2, 1, 0.16, 30, 'dark', 32), screen)
}

// 책이 꽂힌 책장. 오른쪽을 보고 선다.
function shelf(x, y) {
  const front = x + 0.5
  const face = (from, to, low, high, cls) => poly([at(front, from, high), at(front, to, high), at(front, to, low), at(front, from, low)], cls)
  const books = []
  for (let i = 0; i < 18; i++) {
    const row = i < 9 ? 0 : 1
    const left = y + 0.15 + (i % 9) * 0.27
    books.push(face(left, left + 0.22, 7 + row * 27, 23 + row * 27 + (i * 7 % 4) * 2, `book-${(i * 5 + row) % 4}`))
  }
  return [box(x, y, 0.5, 2.7, 60, 'wood'), face(y + 0.1, y + 2.6, 4, 56, 'screen'), ...books]
}

function windows(side, spots) {
  return spots.map(([from, to]) => side === 'right'
    ? poly([at(from, 0, 104), at(to, 0, 104), at(to, 0, 44), at(from, 0, 44)], 'glass')
    : poly([at(0, from, 104), at(0, to, 104), at(0, to, 44), at(0, from, 44)], 'glass'))
}

const ROOMS = {
  plan: { title: '기획 테이블', label: [5.7, 4.7], seats: [[4.7, 1.6], [2.6, 4.1], [4.6, 3.3], [1.2, 3.4], [5.4, 2.5]] },
  dev: { title: '개발실', label: [11.2, 5], seats: [[8.35, 2.6], [11.05, 2.6], [13.75, 2.6], [9.7, 4.2], [12.4, 4.2]] },
  check: { title: '검사실', label: [14.9, 11.1], seats: [[12.0, 8.7], [14.6, 8.7], [12.2, 11.1], [14.4, 10.9]] },
  front: { title: '대표석', label: [10.1, 10.9], seats: [[8.6, 8.2], [7.2, 9.0]] },
  mkt: { title: '마케팅실', label: [7.3, 16.1], seats: [[2.1, 14.5], [5.3, 14.5], [3.8, 16.0], [6.9, 14.9]] },
  study: { title: '자료실', label: [14.9, 16.1], seats: [[13.6, 14.5], [11.2, 14.4], [12.2, 15.9], [10.4, 15.9]] },
  lounge: { title: '휴게실', label: [5.3, 11.2], seats: [px(-282, 338), px(-164, 336), px(-342, 384), px(-224, 382), px(-106, 384), px(-282, 430), px(-164, 428), px(-224, 476)] },
}
const BOSS_SEAT = [8.6, 11.3]

function buildStage() {
  const H = 132
  const scene = svg('svg', { viewBox: `0 0 ${VIEW.join(' ')}`, 'aria-hidden': 'true' },
    poly([at(0, 0, H), at(0, D, H), at(0, D), at(0, 0)], 'wall-l'),
    poly([at(0, 0, H), at(W, 0, H), at(W, 0), at(0, 0)], 'wall-r'),
    ...windows('left', [[1, 3.2], [4, 6.2], [7.6, 9.4], [10, 11.6], [12.8, 14.4], [15, 16.6]]),
    ...windows('right', [[1, 3], [4, 6], [7.6, 9.6], [10.4, 12.4], [13.2, 15.2]]),
    poly([at(0, 0), at(W, 0), at(W, D), at(0, D)], 'floor'),
    rug(0.4, 0.5, 5.8, 4.6, 'plan'), rug(7, 0.5, 8.6, 4.8, 'dev'), rug(0.4, 6.2, 5.6, 5.4, 'lounge'),
    rug(6.4, 6.6, 4.2, 5, 'front'), rug(11, 6.6, 4.6, 5, 'check'),
    rug(0.4, 12.4, 7.7, 4.2, 'mkt'), rug(8.7, 12.4, 6.9, 4.2, 'study'),
    // 뒤에서 앞 순서로 놓는다
    plant(0.4, 0.5), plant(6.3, 0.3), plant(15.1, 0.4),
    box(1.7, 1.9, 2.5, 1.5, 28, 'wood'), box(2.1, 2.2, 0.6, 0.45, 1, 'paper', 28), box(3.1, 2.7, 0.6, 0.45, 1, 'paper', 28),
    desk(7.5, 0.9, 'dev-0'), desk(10.2, 0.9, 'dev-1'), desk(12.9, 0.9, 'dev-2'),
    box(0.6, 6.5, 0.9, 3.0, 17, 'sofa'), box(0.6, 6.5, 0.3, 3.0, 36, 'sofa'), 
    desk(7.7, 6.8, 'front-0'), box(7.5, 9.6, 2.3, 1.0, 30, 'dark'), box(8.0, 9.8, 0.6, 0.45, 1, 'paper', 30),
    desk(11.2, 7.0, 'check-0'), desk(13.8, 7.0, 'check-1'), box(12.5, 9.4, 1.7, 0.9, 27, 'wood'), box(12.9, 9.6, 0.6, 0.45, 1, 'paper', 27),
    desk(1.2, 12.8, 'mkt-0'), desk(4.4, 12.8, 'mkt-1'), plant(7.3, 12.5),
    ...shelf(8.8, 13.4), desk(12.7, 12.8, 'study-0'))
  $('stage').append(scene)
  for (const room of Object.values(ROOMS)) $('stage').append(place(el('span', { class: 'room' }, room.title), room.label))
  $('stage').append(...[makePerson({ id: 'boss', name: '대표', engine: 'boss' })])
  place(people.get('boss').node, BOSS_SEAT)
  // 좁은 화면에서는 가운데부터 보여 준다
  $('pan').scrollLeft = ($('pan').scrollWidth - $('pan').clientWidth) / 2
}

function place(node, [x, y]) {
  const [left, top] = at(x, y)
  node.style.left = `${left / VIEW[0] * 100}%`
  node.style.top = `${top / VIEW[1] * 100}%`
  node.style.zIndex = String(Math.round(top))
  return node
}

// AI마다 머리 모양이 다르다.
const HATS = {
  claude: () => [svg('path', { d: 'M40 22c-1-8 3-14 11-15 0 8-4 13-11 15z', class: 'shade' }), svg('path', { d: 'M40 22c0-6-3-10-9-11 0 6 3 10 9 11z', class: 'shade' })],
  gpt: () => [svg('path', { d: 'M40 22V10', class: 'line' }), svg('circle', { cx: 40, cy: 8, r: 4.5, class: 'shade' })],
  muse: () => [svg('path', { d: 'M20 26c0-10 10-15 22-14s20 6 19 11c-12-4-28-3-41 3z', class: 'shade' }), svg('path', { d: 'M42 12l2-6', class: 'line' })],
  gemini: () => [svg('path', { d: 'M40 1c1.500 8 4 10.500 12 12-8 1.500-10.500 4-12 12-1.500-8-4-10.500-12-12 8-1.500 10.500-4 12-12z', class: 'shade' })],
  pickle: () => [svg('path', { d: 'M37 22c-1-6 0-10 5-13l4 3c-4 2-4 5-3 10z', class: 'shade' }), svg('circle', { cx: 26, cy: 72, r: 2.6, class: 'shade' }), svg('circle', { cx: 55, cy: 68, r: 2.600, class: 'shade' }), svg('circle', { cx: 50, cy: 79, r: 2.2, class: 'shade' })],
  cross: () => [svg('path', { d: 'M22 28c4-12 32-12 36 0z', class: 'shade' }), svg('path', { d: 'M16 29h48', class: 'line' })],
  boss: () => [],
}

const people = new Map()
let picked = null

function makePerson(one) {
  const glasses = one.id === 'reviewer' || one.id === 'security'
  const art = svg('svg', { viewBox: '0 0 80 100', 'aria-hidden': 'true' },
    svg('ellipse', { cx: 40, cy: 93, rx: 24, ry: 6, class: 'shadow' }),
    svg('g', { class: 'bob' },
      ...(HATS[one.engine] ?? HATS.claude)(),
      svg('ellipse', { cx: 32, cy: 90, rx: 6, ry: 4, class: 'shade' }), svg('ellipse', { cx: 48, cy: 90, rx: 6, ry: 4, class: 'shade' }),
      svg('path', { d: 'M17 58c0-24 8-38 23-38s23 14 23 38c0 20-7 31-23 31S17 78 17 58z', class: 'body' }),
      svg('g', { class: 'open' }, svg('circle', { cx: 32, cy: 48, r: 3.4, class: 'ink' }), svg('circle', { cx: 48, cy: 48, r: 3.4, class: 'ink' })),
      svg('path', { d: 'M28 48q4 4 8 0M44 48q4 4 8 0', class: 'line closed' }),
      ...(glasses ? [svg('path', { d: 'M24 48a8 8 0 1 0 16 0a8 8 0 1 0 -16 0M40 48a8 8 0 1 0 16 0a8 8 0 1 0 -16 0', class: 'line' })] : []),
      ...(one.engine === 'boss' ? [svg('path', { d: 'M36 66h8l-2 5 4 13-6 5-6-5 4-13z', fill: '#d97757' })] : []),
      svg('path', { d: 'M36 57q4 4 8 0', class: 'line' })))
  const small = el('small')
  const tag = el('span', { class: 'tag' }, one.name, ' ', small)
  const say = el('span', { class: 'say', hidden: '' })
  const photo = el('img', { class: 'photo', alt: '', hidden: '' })
  const isBoss = one.id === 'boss'
  const node = el(isBoss ? 'div' : 'button', { class: `person c-${one.engine in HATS ? one.engine : 'claude'}`, ...(isBoss ? {} : { type: 'button', onclick: () => pick(one.id) }) }, art, photo, say, tag)
  people.set(one.id, { node, small, say, photo, name: one.name })
  if (isBoss) small.textContent = '나'
  return node
}

function drawPeople(employees) {
  const live = new Set(['boss'])
  const taken = {}
  let rest = 0
  document.querySelectorAll('.screen').forEach(node => node.classList.remove('on'))
  for (const one of employees) {
    live.add(one.id)
    const isNew = !people.has(one.id)
    if (isNew) $('stage').append(makePerson(one))
    const { node, small, say } = people.get(one.id)
    const isIdle = one.status === 'idle'
    // 자리는 방마다 명단 순서대로 정해져 있다. 쉬는 자리도 직원마다 다르다.
    const room = ROOMS[one.room] ? one.room : 'dev'
    const index = (taken[room] = (taken[room] ?? -1) + 1)
    // 휴게실이 다 차면 자기 자리에서 쉰다
    const goesToLounge = isIdle && one.kind !== 'captain' && rest < ROOMS.lounge.seats.length
    const spot = goesToLounge ? seatOf('lounge', rest) : seatOf(room, index)
    if (one.kind !== 'captain') rest += 1
    place(node, spot)
    node.classList.toggle('idle', isIdle)
    node.classList.toggle('working', one.status === 'working')
    node.classList.toggle('waiting', one.status === 'waiting')
    const label = one.standIn ? `${one.standIn} 대타` : one.engineLabel
    small.textContent = isIdle && one.kind !== 'captain' ? '' : label
    showAvatar(one.id, one.status)
    say.hidden = isIdle || !one.activity
    say.textContent = one.activity
    node.title = `${label}. ${one.strength}`
    node.setAttribute('aria-label', `${one.name}, ${label}, ${isIdle ? '쉬는 중' : one.activity}. 누르면 이 직원에게 지시합니다.`)
    if (!isIdle) document.querySelector(`.screen[data-seat="${room}-${index}"]`)?.classList.add('on')
  }
  for (const [id, one] of people) {
    if (live.has(id)) continue
    one.node.remove()
    people.delete(id)
    if (picked === id) pick('captain')
  }
}

// 대표가 넣은 그림. 자세별 그림이 없으면 기본 그림을, 그것도 없으면 그려 둔 캐릭터를 쓴다.
let avatars = {}
const pictures = new Map()

async function showAvatar(id, status) {
  const { node, photo } = people.get(id)
  const mine = avatars[id] ?? {}
  const pose = status !== 'idle' && mine.working ? 'working' : status === 'idle' && mine.idle ? 'idle' : 'base'
  const wanted = mine[pose] ? `${id}/${pose}/${mine[pose]}` : ''
  if (photo.dataset.shown === wanted) return
  photo.dataset.shown = wanted
  if (wanted) {
    if (!pictures.has(wanted)) pictures.set(wanted, loadPicture(id, pose))
    const url = await pictures.get(wanted)
    if (photo.dataset.shown !== wanted) return
    if (url) photo.src = url
    else pictures.delete(wanted)
    photo.hidden = !url
  } else {
    photo.hidden = true
  }
  node.classList.toggle('has-photo', !photo.hidden)
}

async function loadPicture(id, pose) {
  const query = new URLSearchParams({ p: PROJECT, id, pose })
  const res = await fetch(`/api/avatar?${query}`, { headers: { Authorization: `Bearer ${KEY}` } })
  return res.ok ? URL.createObjectURL(await res.blob()) : null
}

function seatOf(room, index) {
  const seats = ROOMS[room].seats
  const [x, y] = seats[index % seats.length]
  const shift = Math.floor(index / seats.length) * 0.5
  return [x + shift, y + shift]
}

function pick(id) {
  picked = id === 'captain' || id === picked ? null : id
  for (const [key, one] of people) one.node.classList.toggle('picked', key === picked)
  $('to').textContent = `${picked ? people.get(picked).name : '대장'}에게`
  $('to-reset').hidden = !picked
  $('text').focus({ preventScroll: true })
}

// ── 대화와 일감 ───────────────────────────────────────
const clock = new Intl.DateTimeFormat('ko-KR', { hour: 'numeric', minute: '2-digit' })
const nameOf = id => (id === 'boss' ? '대표' : people.get(id)?.name ?? '초빙 전문가')
let drawnFeed = ''

function drawFeed(messages) {
  const mark = `${messages.length}:${messages.at(-1)?.id}`
  if (mark === drawnFeed) return
  drawnFeed = mark
  const feed = $('feed')
  const wasAtEnd = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 60
  feed.replaceChildren(...(messages.length ? messages.map(drawMessage) : [el('li', { class: 'empty' }, '아직 오간 말이 없습니다. 아래에 첫 지시를 적으세요.')]))
  if (wasAtEnd) feed.scrollTop = feed.scrollHeight
}

function drawMessage(one) {
  const isMine = one.from === 'boss'
  const text = one.job && one.kind !== 'system'
    ? el('button', { class: 'text', type: 'button', onclick: () => showJob(one.job) }, one.text ?? '')
    : el('p', { class: 'text' }, one.text ?? '')
  return el('li', { class: `msg${isMine ? ' mine' : ''}${one.kind === 'system' ? ' system' : ''}` },
    el('p', { class: 'who' }, ...(isMine ? [] : [el('b', {}, nameOf(one.from)), ' ']), `${nameOf(one.to)}에게 ${clock.format(one.at)}`), text)
}

const STATES = { running: '하는 중', done: '끝남', failed: '못 끝냄', cancelled: '멈춤', applied: '원본에 반영됨', undone: '되돌림', replaced: '새 일감으로 대체됨' }
const VERDICTS = { pass: '리뷰 통과', fix: '수정 필요', unknown: '판정 없음' }
const needsApply = job => job.state === 'done' && job.files?.length > 0
const jobMeta = job => [nameOf(job.by), STATES[job.state], needsApply(job) && !job.verdict ? '리뷰 전' : VERDICTS[job.verdict], job.files?.length ? `파일 ${job.files.length}개` : ''].filter(Boolean).join(', ')

function drawJobs(jobs) {
  const waiting = jobs.filter(needsApply).length
  $('waiting').textContent = waiting ? `(반영 전 ${waiting})` : ''
  $('jobs').replaceChildren(...(jobs.length ? [...jobs].reverse().map(job => el('li', {},
    el('button', { type: 'button', onclick: () => showJob(job.id) }, el('span', { class: 'title' }, job.title ?? job.id), el('span', { class: 'meta' }, jobMeta(job)))))
    : [el('li', { class: 'empty' }, '직원에게 맡긴 일감이 여기에 쌓입니다.')]))
}

async function showJob(id) {
  const { job, brief, report, diff } = await api(`/api/job?id=${encodeURIComponent(id)}`)
  $('detail-title').textContent = job.title
  $('detail-meta').textContent = jobMeta(job)
  $('detail-cancel').hidden = job.state !== 'running'
  $('detail-cancel').onclick = async () => {
    await api('/api/cancel', { id })
    $('detail').close()
  }
  const part = (title, body) => (body ? [el('h3', {}, title), body] : [])
  $('detail-body').replaceChildren(
    ...part('보고', report ? el('pre', {}, report) : job.error ? el('pre', {}, job.error) : null),
    ...part('바뀐 내용', diff ? el('pre', { class: 'diff' }, ...diff.split('\n').map(line => el('span', { class: /^\+(?!\+\+)/.test(line) ? 'add' : /^-(?!--)/.test(line) ? 'del' : '' }, `${line}\n`))) : null),
    ...part('대장의 지시서', el('pre', {}, brief)))
  $('detail').showModal()
}

// ── 서버와 주고받기 ───────────────────────────────────
async function api(path, body) {
  const url = `${path}${path.includes('?') ? '&' : '?'}p=${encodeURIComponent(PROJECT)}`
  const res = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${KEY}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error)
  return data
}

let version = ''
let isAway = false
async function refresh() {
  try {
    const data = await api(`/api/state?since=${encodeURIComponent(version)}`)
    if (data.version !== version || isAway) {
      version = data.version
      isAway = false
      if (data.state) draw(data)
      else version = ''
    }
  } catch (error) {
    isAway = true
    presence(error instanceof TypeError ? '사무실 서버가 꺼졌습니다. 터미널에서 office open 으로 다시 여세요.' : error.message, true)
  }
  setTimeout(refresh, document.hidden ? 4000 : 1000)
}

function draw({ project, state, captain, pending, avatars: latest }) {
  avatars = latest
  document.title = `${project.name} - AI 오피스`
  $('project').textContent = project.name
  $('working').textContent = state.working
  $('total').textContent = `, 직원 ${state.employees.length}명`
  presence(captain ? '대장이 지시를 기다립니다' : `대장이 자리에 없습니다. Claude Code에서 /office 를 입력하세요.${pending ? ` 기다리는 지시 ${pending}개` : ''}`, !captain)
  drawPeople(state.employees)
  showAvatar('boss', 'working')
  drawFeed(state.messages)
  drawJobs(state.jobs)
}

function presence(text, isBad) {
  if ($('presence').textContent !== text) $('presence').textContent = text
  $('presence').classList.toggle('away', isBad)
}

function note(text, isBad = false) {
  $('note').textContent = text
  $('note').classList.toggle('bad', isBad)
}

$('order').addEventListener('submit', async event => {
  event.preventDefault()
  const text = $('text').value.trim()
  if (!text) return note('시킬 일을 먼저 적으세요.', true)
  const button = event.submitter ?? event.target.querySelector('[type=submit]')
  button.disabled = true
  try {
    await api('/api/order', { text, to: picked ?? 'captain' })
    $('text').value = ''
    note($('presence').classList.contains('away') ? '접수함에 넣었습니다. 대장이 오면 시작합니다.' : '대장에게 보냈습니다.')
    $('feed').scrollTop = $('feed').scrollHeight
  } catch (error) {
    note(`보내지 못했습니다. ${error.message}`, true)
  } finally {
    button.disabled = false
  }
})
// 한글 조합 중의 Enter는 글자를 확정하는 것이라 보내지 않는다.
$('text').addEventListener('keydown', event => {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  $('order').requestSubmit()
})
$('to-reset').addEventListener('click', () => pick('captain'))
$('detail-close').addEventListener('click', () => $('detail').close())

const tabs = [['tab-feed', 'feed'], ['tab-jobs', 'jobs']]
for (const [tab, panel] of tabs) {
  const open = () => tabs.forEach(([otherTab, otherPanel]) => {
    $(otherTab).setAttribute('aria-selected', String(otherTab === tab))
    $(otherTab).tabIndex = otherTab === tab ? 0 : -1
    $(otherPanel).hidden = otherPanel !== panel
  })
  $(tab).addEventListener('click', open)
  $(tab).addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    const other = $(tabs.find(([id]) => id !== tab)[0])
    other.click()
    other.focus()
  })
}

buildStage()
if (KEY && PROJECT) refresh()
else presence('주소에 열쇠가 없습니다. 터미널에서 office open 으로 여세요.', true)
