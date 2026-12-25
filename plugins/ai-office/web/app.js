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
// 바닥은 16×17칸에서 시작하고, 부서 두 개가 늘 때마다 앞쪽으로 넓어진다.
// x는 오른쪽 아래, y는 왼쪽 아래로 뻗는다.
const W = 16, T = 41, BASE = 17, WING = 4.7
let D = BASE
let CORNER = 0
let VIEW = [0, 0]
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

const BUILT_IN_ROOMS = {
  plan: { label: [5.7, 4.7], seats: [[4.7, 1.6], [2.6, 4.1], [4.6, 3.3], [1.2, 3.4], [5.4, 2.5]] },
  dev: { label: [11.2, 5], seats: [[8.35, 2.6], [11.05, 2.6], [13.75, 2.6], [9.7, 4.2], [12.4, 4.2]] },
  check: { label: [14.9, 11.1], seats: [[12.0, 8.7], [14.6, 8.7], [12.2, 11.1], [14.4, 10.9]] },
  front: { label: [10.1, 10.9], seats: [[8.6, 8.2], [7.2, 9.0]] },
  mkt: { label: [7.3, 16.1], seats: [[2.1, 14.5], [5.3, 14.5], [3.8, 16.0], [6.9, 14.9]] },
  study: { label: [14.9, 16.1], seats: [[13.6, 14.5], [11.2, 14.4], [12.2, 15.9], [10.4, 15.9]] },
  lounge: { title: '휴게실', label: [5.3, 11.2], seats: [px(-282, 338), px(-160, 336), px(-346, 394), px(-222, 392), px(-98, 394)] },
}
const BOSS_SEAT = [8.6, 11.3]
let ROOMS = {}
let builtFor = null

// 부서가 바뀌면 사무실을 다시 짓는다. 추가한 부서는 앞쪽에 두 칸씩 붙는다.
function buildStage(departments) {
  const mark = JSON.stringify(departments.map(one => [one.id, one.name]))
  if (mark === builtFor) return
  builtFor = mark
  const extra = departments.filter(one => one.isCustom)
  D = BASE + Math.ceil(extra.length / 2) * WING
  CORNER = D * T + 20
  VIEW = [(W + D) * T + 40, 132 + (W + D) * T / 2 + 36]
  ROOMS = { lounge: BUILT_IN_ROOMS.lounge }
  for (const one of departments) if (BUILT_IN_ROOMS[one.id]) ROOMS[one.id] = { ...BUILT_IN_ROOMS[one.id], title: one.name }
  const wings = extra.map((one, index) => {
    const x = index % 2 ? 8.7 : 0.4
    const y = BASE + Math.floor(index / 2) * WING + 0.1
    ROOMS[one.id] = { title: one.name, label: [x + 6, y + 3.7], seats: [[x + 1.7, y + 2.1], [x + 4.7, y + 2.1], [x + 3.2, y + 3.6], [x + 6.2, y + 2.4]] }
    return [rug(x, y, index % 2 ? 6.9 : 7.7, 4.2, `x${index % 3}`), desk(x + 0.8, y + 0.4, `${one.id}-0`), desk(x + 3.8, y + 0.4, `${one.id}-1`), plant(x + 6.1, y + 0.2)]
  })

  const H = 132
  const leftWindows = [[1, 3.2], [4, 6.2], [7.6, 9.4], [10, 11.6], [12.8, 14.4], [15, 16.6]]
  for (let y = BASE; y + 4 < D; y += WING) leftWindows.push([y + 0.8, y + 3.4])
  const scene = svg('svg', { viewBox: `0 0 ${VIEW.join(' ')}`, 'aria-hidden': 'true' },
    poly([at(0, 0, H), at(0, D, H), at(0, D), at(0, 0)], 'wall-l'),
    poly([at(0, 0, H), at(W, 0, H), at(W, 0), at(0, 0)], 'wall-r'),
    ...windows('left', leftWindows),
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
    ...shelf(8.8, 13.4), desk(12.7, 12.8, 'study-0'), ...wings.flat())

  people.clear()
  const stage = $('stage')
  const ratio = VIEW[0] / VIEW[1]
  stage.style.aspectRatio = String(ratio)
  stage.style.setProperty('--ratio', ratio.toFixed(3))
  stage.replaceChildren(scene, ...Object.values(ROOMS).map(room => place(el('span', { class: 'room' }, room.title), room.label)),
    place(makePerson({ id: 'boss', name: '대표', engine: 'boss' }), BOSS_SEAT))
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

const looks = one => (one.engine in HATS ? one.engine : 'claude')
const wearsGlasses = one => ['reviewer', 'security'].includes(one.id) || Boolean(one.gate)

function makePerson(one) {
  const glasses = wearsGlasses(one)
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
  const node = el(isBoss ? 'div' : 'button', { class: `person c-${looks(one)}`, ...(isBoss ? {} : { type: 'button', onclick: () => openRoom(`dm:${one.id}`) }) }, art, photo, say, tag)
  people.set(one.id, { node, small, say, photo })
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
    node.setAttribute('aria-label', `${one.name}, ${label}, ${isIdle ? '쉬는 중' : one.activity}. 누르면 1:1 채팅을 엽니다.`)
    if (!isIdle) document.querySelector(`.screen[data-seat="${room}-${index}"]`)?.classList.add('on')
  }
  for (const [id, one] of people) {
    if (live.has(id)) continue
    one.node.remove()
    people.delete(id)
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

// ── 채팅 ──────────────────────────────────────────────
const store = {
  get: (key, fallback) => { try { return JSON.parse(localStorage.getItem(`office:${PROJECT}:${key}`)) ?? fallback } catch { return fallback } },
  set: (key, value) => { try { localStorage.setItem(`office:${PROJECT}:${key}`, JSON.stringify(value)) } catch { /* 저장이 막힌 브라우저 */ } },
}
let state = null
let roomId = store.get('room', 'main')
let replyTo = null
let drawnRoom = ''
const lastRead = store.get('read', {})

const clock = new Intl.DateTimeFormat('ko-KR', { hour: 'numeric', minute: '2-digit' })
const dayName = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' })
const employee = id => state.employees.find(one => one.id === id)
const nameOf = id => (id === 'boss' ? '대표' : employee(id)?.name ?? '함께한 직원')
const roomOf = id => state.rooms.find(one => one.id === id)
const messagesIn = id => state.messages.filter(one => (one.room ?? 'main') === id)
const isNotice = one => one.kind === 'system' || one.from === 'office'
const unreadIn = id => messagesIn(id).filter(one => one.from !== 'boss' && !isNotice(one) && one.at > (lastRead[id] ?? 0)).length

function face(id) {
  const one = employee(id) ?? { id, engine: id === 'boss' ? 'boss' : 'claude' }
  const node = el('span', { class: `face c-${looks(one)}`, 'aria-hidden': 'true' })
  const mine = avatars[id]
  if (mine?.base) {
    const key = `${id}/base/${mine.base}`
    if (!pictures.has(key)) pictures.set(key, loadPicture(id, 'base'))
    pictures.get(key).then(url => url && node.replaceChildren(el('img', { alt: '', src: url })))
  }
  node.append(svg('svg', { viewBox: '12 0 56 66' }, ...(HATS[one.engine] ?? HATS.claude)(),
    svg('path', { d: 'M17 58c0-24 8-38 23-38s23 14 23 38c0 20-7 31-23 31S17 78 17 58z', class: 'body' }),
    svg('circle', { cx: 32, cy: 48, r: 3.4, class: 'ink' }), svg('circle', { cx: 48, cy: 48, r: 3.4, class: 'ink' }),
    ...(wearsGlasses(one) ? [svg('path', { d: 'M24 48a8 8 0 1 0 16 0a8 8 0 1 0 -16 0M40 48a8 8 0 1 0 16 0a8 8 0 1 0 -16 0', class: 'line' })] : []),
    svg('path', { d: 'M36 57q4 4 8 0', class: 'line' })))
  return node
}

function drawRooms() {
  const row = room => {
    const last = messagesIn(room.id).at(-1)
    const unread = room.id === roomId && document.body.classList.contains('in-room') ? 0 : unreadIn(room.id)
    const faces = room.isDirect ? room.members : room.members.slice(0, 4)
    return el('li', {}, el('button', { type: 'button', class: 'room-row', onclick: () => openRoom(room.id) },
      el('span', { class: `faces${faces.length === 1 ? ' one' : ''}` }, ...faces.map(face)),
      el('div', {}, el('b', {}, room.name, ...(room.isDirect ? [] : [' ', el('span', {}, String(room.members.length + 1))])),
        el('p', {}, last ? `${last.from === 'boss' || isNotice(last) || room.isDirect ? '' : `${nameOf(last.from)}: `}${last.text}` : room.goal || employee(room.members[0])?.strength || '')),
      el('span', { class: 'when' }, last ? clock.format(last.at) : '', ...(unread ? [el('span', { class: 'badge' }, String(unread))] : []))))
  }
  const talked = one => messagesIn(one.id).at(-1)?.at ?? 0
  const groups = state.rooms.filter(one => !one.isDirect)
  const direct = state.rooms.filter(one => one.isDirect).sort((a, b) => talked(b) - talked(a))
  $('room-list').replaceChildren(...groups.map(row), el('li', {}, el('h3', {}, '1:1 채팅')), ...direct.map(row))
  const total = state.rooms.reduce((sum, one) => sum + (one.id === roomId && document.body.classList.contains('in-room') ? 0 : unreadIn(one.id)), 0)
  badge('unread', total)
  document.title = `${total ? `(${total}) ` : ''}${$('project').textContent} - AI 오피스`
}

function badge(id, count) {
  $(id).textContent = String(count)
  $(id).hidden = !count
}

function openRoom(id) {
  if (!state || !roomOf(id)) id = 'main'
  roomId = id
  store.set('room', id)
  drawnRoom = ''
  setReply(null)
  document.body.classList.add('in-room')
  showTab('chat')
  $('rooms').hidden = true
  $('talk').hidden = false
  drawTalk()
  drawRooms()
  if (matchMedia('(min-width: 961px)').matches) $('text').focus({ preventScroll: true })
}

function closeRoom() {
  document.body.classList.remove('in-room')
  $('rooms').hidden = false
  $('talk').hidden = true
  drawRooms()
}

function drawTalk() {
  const room = roomOf(roomId)
  const messages = messagesIn(roomId)
  const typing = state.employees.filter(one => one.chat === roomId)
  $('talk-name').textContent = room.name
  $('talk-sub').textContent = room.isDirect ? `${employee(room.members[0]).engineLabel}. ${employee(room.members[0]).strength}` : `나, ${room.members.map(nameOf).join(', ')}`
  $('stop').hidden = !typing.length

  const mark = JSON.stringify([roomId, messages.length, messages.at(-1)?.id, typing.map(one => [one.id, one.activity, one.standIn]), state.jobs.length, avatars])
  if (mark === drawnRoom) return
  const feed = $('feed')
  const isNew = !drawnRoom
  const wasAtEnd = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 80
  drawnRoom = mark

  const items = []
  let before = null
  let day = ''
  for (const one of messages) {
    if (day !== new Date(one.at).toDateString()) {
      day = new Date(one.at).toDateString()
      items.push(el('li', { class: 'day' }, dayName.format(one.at)))
      before = null
    }
    if (isNotice(one)) {
      items.push(el('li', { class: 'notice' }, one.from === 'office' ? one.text : `${nameOf(one.from)}: ${one.text}`))
      before = null
      continue
    }
    items.push(drawMessage(one, before?.from === one.from && one.at - before.at < 180_000 && !one.replyTo, messages))
    before = one
  }
  for (const one of typing) {
    items.push(el('li', { class: 'msg typing' }, face(one.id), el('p', { class: 'who' }, el('b', {}, one.name), one.standIn ? ` ${one.standIn} 대타` : ''), el('div', { class: 'row' }, el('div', { class: 'bubble' }, one.activity || '답장 쓰는 중'))))
  }
  const last = messages.at(-1)
  if (!typing.length && last?.from === 'boss' && last.kind === 'chat' && Date.now() - last.at < 60_000) {
    items.push(el('li', { class: 'notice' }, '답할 직원을 찾는 중'))
  }
  if (!items.length) {
    items.push(el('li', { class: 'empty' }, room.isDirect
      ? `${room.name}에게 바로 물어보세요. 다른 직원의 도움이 필요하면 알아서 부릅니다.`
      : '무엇이든 말해 보세요. 맞는 직원이 답하고, 만들 일은 대장이 맡아 진행합니다.'))
  }
  feed.replaceChildren(...items)
  if (isNew || wasAtEnd || messages.at(-1)?.from === 'boss') feed.scrollTop = feed.scrollHeight
  if (!document.hidden && messages.length) {
    lastRead[roomId] = messages.at(-1).at
    store.set('read', lastRead)
  }
}

function drawMessage(one, isMore, messages) {
  const isMine = one.from === 'boss'
  const quoted = one.replyTo ? messages.find(other => other.id === one.replyTo) : null
  // 바로 앞 말에 대한 답이면 인용을 붙이지 않는다.
  const showQuote = quoted && (isMine || messages[messages.indexOf(one) - 1]?.id !== quoted.id)
  const said = one.kind === 'assign' ? `@${nameOf(one.to)} ${one.text}` : one.text ?? ''
  const bubble = el('div', { class: 'bubble' },
    ...(showQuote ? [el('p', { class: 'quote' }, `${nameOf(quoted.from)}: ${quoted.text}`)] : []),
    el('p', {}, ...richText(said)),
    ...(one.data?.order ? [el('p', { class: 'passed' }, `대장에게 넘긴 일: ${one.data.order}`)] : []),
    ...(one.job ? [el('button', { type: 'button', onclick: () => showJob(one.job) }, one.kind === 'assign' ? '지시서 보기' : '결과 보기')] : []))
  const meta = el('div', { class: 'meta' },
    el('button', { type: 'button', onclick: () => setReply(one) }, '답장'), el('span', {}, clock.format(one.at)))
  if (isMine) return el('li', { class: `msg mine${isMore ? ' more' : ''}` }, el('div', { class: 'row' }, bubble, meta))
  return el('li', { class: `msg${isMore ? ' more' : ''}` }, face(one.from),
    el('p', { class: 'who' }, el('b', {}, nameOf(one.from)), one.data?.standIn ? ` ${one.data.standIn} 대타` : ''),
    el('div', { class: 'row' }, bubble, meta))
}

// 부른 이름과 **굵은 글씨**, `코드`, https 주소만 꾸민다. 나머지는 글자 그대로 둔다.
function richText(text) {
  const names = ['대표', ...state.employees.flatMap(one => [one.name, one.name.replace(/\s/g, '')])].sort((a, b) => b.length - a.length).map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const link = (label, href) => el('a', { href, target: '_blank', rel: 'noreferrer noopener' }, label)
  const pattern = new RegExp([
    `(?<at>@(?:${names.join('|')}))`,
    '\\*\\*(?<bold>[^*\\n]+)\\*\\*',
    '`(?<code>[^`\\n]+)`',
    '\\[(?<label>[^\\]\\n]+)\\]\\((?<to>https://[^\\s)]+)\\)',
    '(?<url>https://[^\\s<>"\')\\]]+)',
  ].join('|'), 'g')
  const out = []
  let end = 0
  for (const hit of String(text).matchAll(pattern)) {
    out.push(text.slice(end, hit.index))
    end = hit.index + hit[0].length
    const { at, bold, code, label, to, url } = hit.groups
    out.push(at ? el('span', { class: 'at' }, at) : bold ? el('b', {}, bold) : code ? el('code', {}, code) : link(label ?? url, to ?? url))
  }
  out.push(text.slice(end))
  return out
}

function setReply(one) {
  replyTo = one?.id ?? null
  $('reply').hidden = !one
  if (!one) return
  $('reply-text').textContent = `${nameOf(one.from)}에게 답장: ${one.text}`
  $('text').focus()
}

function note(text) {
  $('note').textContent = text
  $('note').hidden = !text
}

$('write').addEventListener('submit', async event => {
  event.preventDefault()
  const text = $('text').value.trim()
  if (!text) return
  const button = $('write').querySelector('[type=submit]')
  button.disabled = true
  try {
    await api('/api/chat', { text, room: roomId, replyTo })
    $('text').value = ''
    closeMentions()
    setReply(null)
    note('')
    refreshSoon()
  } catch (error) {
    note(`보내지 못했습니다. ${error.message}`)
  } finally {
    button.disabled = false
    $('text').focus()
  }
})

// @를 치면 부를 직원을 보여 준다.
let choices = []
let chosen = 0
function mentionAtCaret() {
  const before = $('text').value.slice(0, $('text').selectionStart)
  const hit = before.match(/(?:^|\s)@([^\s@]{0,12}(?: [^\s@]{0,8})?)$/)
  return hit ? { word: hit[1], start: before.length - hit[1].length - 1 } : null
}
function updateMentions() {
  const now = mentionAtCaret()
  const plain = value => value.replace(/\s/g, '').toLowerCase()
  choices = now ? state.employees.filter(one => !one.isGuest && plain(one.name).includes(plain(now.word)) && `dm:${one.id}` !== roomId) : []
  if (now && choices.some(one => now.word === `${one.name} ` || now.word === one.name)) choices = []
  chosen = 0
  drawMentions()
}
function drawMentions() {
  $('mentions').hidden = !choices.length
  $('mentions').replaceChildren(...choices.map((one, index) => el('li', { role: 'option', 'aria-selected': String(index === chosen), onmousedown: event => { event.preventDefault(); insertMention(one) } },
    face(one.id), el('div', {}, el('b', {}, one.name), el('p', {}, one.strength)))))
  $('mentions').querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
}
function closeMentions() {
  choices = []
  drawMentions()
}
function insertMention(one) {
  const field = $('text')
  const now = mentionAtCaret()
  if (!now) return closeMentions()
  field.setRangeText(`@${one.name} `, now.start, field.selectionStart, 'end')
  closeMentions()
  field.focus()
}
$('text').addEventListener('input', updateMentions)
$('text').addEventListener('blur', closeMentions)
$('text').addEventListener('keydown', event => {
  // 한글 조합 중의 Enter는 글자를 확정하는 것이라 보내지 않는다.
  if (event.isComposing || event.keyCode === 229) return
  if (choices.length) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (step) {
      event.preventDefault()
      chosen = (chosen + step + choices.length) % choices.length
      return drawMentions()
    }
    if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault()
      return insertMention(choices[chosen])
    }
    if (event.key === 'Escape') return closeMentions()
  }
  // 휴대폰에서는 Enter가 줄바꿈이다.
  if (event.key === 'Enter' && !event.shiftKey && matchMedia('(hover: hover)').matches) {
    event.preventDefault()
    $('write').requestSubmit()
  }
})
$('back').addEventListener('click', closeRoom)
$('stop').addEventListener('click', () => api('/api/chat/stop', { room: roomId }).then(refreshSoon, error => note(error.message)))
$('reply-cancel').addEventListener('click', () => setReply(null))

// ── 일감 ──────────────────────────────────────────────
const STATES = { running: '하는 중', done: '끝남', failed: '못 끝냄', cancelled: '멈춤', applied: '원본에 반영됨', undone: '되돌림', replaced: '새 일감으로 대체됨' }
const VERDICTS = { pass: '통과', fix: '수정 필요', unknown: '판정 없음' }
const needsApply = job => job.state === 'done' && job.files?.length > 0
const jobMeta = job => [nameOf(job.by), STATES[job.state], job.verdict ? `검토 ${VERDICTS[job.verdict]}` : needsApply(job) ? '검토 전' : '',
  ...Object.entries(job.gates ?? {}).map(([id, verdict]) => `${nameOf(id)} ${VERDICTS[verdict]}`), job.files?.length ? `파일 ${job.files.length}개` : ''].filter(Boolean).join(', ')

function drawJobs() {
  badge('waiting', state.jobs.filter(needsApply).length)
  const used = Object.entries(state.usage).map(([id, count]) => `${{ gpt: 'GPT', muse: 'Muse', gemini: 'Gemini', pickle: '피클', claude: 'Claude' }[id] ?? id} ${count}번`)
  $('jobs').replaceChildren(
    el('p', { class: 'usage' }, used.length ? `오늘 부른 횟수: ${used.join(', ')}. 단톡방은 AI마다 하루 ${state.dailyLimit}번까지 부릅니다.` : '오늘은 아직 AI를 부르지 않았습니다.'),
    state.jobs.length
      ? el('ul', {}, ...[...state.jobs].reverse().map(job => el('li', {}, el('button', { type: 'button', onclick: () => showJob(job.id) }, el('span', { class: 'title' }, job.title ?? job.id), el('span', { class: 'meta' }, jobMeta(job))))))
      : el('p', { class: 'empty' }, '직원에게 맡긴 일감이 여기에 쌓입니다.'))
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

// ── 부서 추가 ─────────────────────────────────────────
const ENGINE_NAMES = { gpt: 'GPT', claude: 'Claude', gemini: 'Gemini', muse: 'Muse', pickle: '피클' }

async function openDepartments() {
  $('dept-note').textContent = ''
  await drawDepartments()
  if (!$('dept-people').children.length) addPersonFields()
  $('dept').showModal()
}

async function drawDepartments() {
  const { catalog, added } = await api('/api/departments')
  const card = (one, label, body, ask) => el('article', {}, el('b', {}, one.name), el('p', { class: 'soft' }, `${one.goal} 직원: ${one.employees.map(person => person.name).join(', ')}`),
    el('button', { type: 'button', onclick: () => { if (!ask || confirm(ask)) changeDepartment(body) } }, label))
  const ready = catalog.filter(one => !one.isAdded)
  $('dept-ready').replaceChildren(
    ...(ready.length ? [el('h3', {}, '바로 추가할 수 있는 부서'), ...ready.map(one => card(one, '추가', { add: one.id }))] : []),
    ...(added.length ? [el('h3', {}, '추가한 부서'), ...added.map(one => card(one, '없애기', { remove: one.id }, `${one.name}을(를) 없앨까요? 직원 지침도 함께 지워집니다.`))] : []))
}

async function changeDepartment(body) {
  try {
    await api('/api/departments', body)
    $('dept-note').textContent = ''
    await drawDepartments()
    refreshSoon()
    return true
  } catch (error) {
    $('dept-note').textContent = error.message
    return false
  }
}

function addPersonFields() {
  const count = $('dept-people').children.length
  if (count >= 4) return
  const field = (label, control) => el('label', {}, label, control)
  $('dept-people').append(el('fieldset', {}, el('legend', {}, `직원 ${count + 1}`),
    field('이름', el('input', { name: 'person', maxlength: '14', required: '', placeholder: '예: 대본 작가' })),
    field('AI', el('select', { name: 'engine' }, ...Object.entries(ENGINE_NAMES).map(([id, name]) => el('option', { value: id }, name)))),
    field('할 수 있는 일', el('select', { name: 'mode' }, el('option', { value: 'write' }, '파일 만들고 고치기'), el('option', { value: 'read' }, '읽고 글로 답하기'))),
    field('잘하는 일', el('input', { name: 'strength', maxlength: '200', required: '', placeholder: '예: 30초 쇼츠 대본' })),
    field('일하는 방법 (선택)', el('textarea', { name: 'guide', placeholder: '지켜야 할 규칙을 한 줄에 하나씩' }))))
  $('dept-more').hidden = count + 1 >= 4
}

$('dept-open').addEventListener('click', () => openDepartments().catch(error => presence(error.message, true)))
$('dept-more').addEventListener('click', addPersonFields)
$('dept-form').addEventListener('submit', async event => {
  event.preventDefault()
  const form = event.target
  const employees = [...$('dept-people').children].map(set => {
    const value = name => set.querySelector(`[name="${name}"]`).value.trim()
    return { name: value('person'), engine: value('engine'), mode: value('mode'), strength: value('strength'), guide: value('guide') }
  })
  if (!await changeDepartment({ name: form.elements.name.value.trim(), goal: form.elements.goal.value.trim(), employees })) return
  form.reset()
  $('dept-people').replaceChildren()
  addPersonFields()
  $('dept').close()
})
document.querySelectorAll('dialog [data-close]').forEach(button => button.addEventListener('click', () => button.closest('dialog').close()))

// ── 화면 바꾸기 ───────────────────────────────────────
function showTab(tab) {
  document.body.dataset.tab = tab
  document.querySelectorAll('.tabs button').forEach(button => button.setAttribute('aria-current', String(button.dataset.tab === tab)))
  $('jobs').hidden = tab !== 'jobs'
  const inRoom = document.body.classList.contains('in-room')
  $('rooms').hidden = tab !== 'chat' || inRoom
  $('talk').hidden = tab !== 'chat' || !inRoom
}
document.querySelectorAll('.tabs button').forEach(button => button.addEventListener('click', () => {
  // 채팅을 보는 중에 채팅을 또 누르면 목록으로 간다
  if (button.dataset.tab === 'chat' && document.body.dataset.tab === 'chat') closeRoom()
  showTab(button.dataset.tab)
}))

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
let timer = 0
async function refresh() {
  clearTimeout(timer)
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
    note($('presence').textContent)
  }
  clearTimeout(timer)
  timer = setTimeout(refresh, document.hidden ? 4000 : 1000)
}
const refreshSoon = () => { clearTimeout(timer); timer = setTimeout(refresh, 150) }

function draw({ project, state: latest, captain, pending, avatars: latestAvatars }) {
  const isFirst = !state
  if (isAway === false && $('note').textContent.startsWith('사무실 서버')) note('')
  state = latest
  avatars = latestAvatars
  $('project').textContent = project.name
  $('working').textContent = state.working
  $('total').textContent = `, 직원 ${state.employees.length}명`
  presence(captain ? '대장이 지시를 기다립니다' : `대장이 자리에 없습니다. 만들 일을 맡기려면 Claude Code에서 /office 를 입력하세요.${pending ? ` 기다리는 지시 ${pending}개` : ''}`, !captain)
  buildStage(state.departments)
  drawPeople(state.employees)
  showAvatar('boss', 'working')
  drawJobs()
  if (!roomOf(roomId)) roomId = 'main'
  if (isFirst && matchMedia('(min-width: 961px)').matches) openRoom(roomId)
  else if (document.body.classList.contains('in-room')) drawTalk()
  drawRooms()
}

function presence(text, isBad) {
  if ($('presence').textContent !== text) $('presence').textContent = text
  $('presence').classList.toggle('away', isBad)
}

showTab('chat')
if (KEY && PROJECT) refresh()
else presence('주소에 열쇠가 없습니다. 터미널에서 office open 으로 여세요.', true)
