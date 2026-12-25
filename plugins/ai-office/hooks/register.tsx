// Claude Code 화면 안의 사무실 패널.
// 하는 일은 두 가지다. 기록을 읽어 직원들을 그리고, 접수함에 온 지시를 이 대화에 넣는다.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { clip, duration, findRoot, normalizePath, parseEvents, projectKey, reduce } from '../lib/core.mjs'
import { mergeConfig, ROOMS } from '../lib/roster.mjs'
import type { OfficeEmployee, OfficeView } from '../types'

const PANE = 'ai-office'
const TICK_MS = 1200
const BEAT_MS = 5000
const ORDER_MARK = '[AI 오피스 지시창]'

const view = atom({ plugin: 'ai-office', key: 'view' } as const, null, { shape: 'view-1' })
const isOpen = atom({ plugin: 'ai-office', key: 'isOpen' } as const, false)

const COLORS: Record<string, string> = {
  claude: '#D97757', gpt: '#2FA37C', muse: '#8B6CE0', gemini: '#4C8DF0', pickle: '#7FA83A', cross: '#C58A2B',
}

type Place = { root: string; name: string; dir: string; storeKey: string }

// 이 세션이 앉은 자리. 다시 불러오면 session.start에서 새로 채운다.
const desk: { place: Place | null; isBusy: boolean; lastBeat: number; lastSeen: string } = {
  place: null, isBusy: false, lastBeat: 0, lastSeen: '',
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'office',
      description: 'AI 오피스 열기. 화면: 브라우저로 열기, 퇴근: 닫기',
      argumentHint: '[화면 | 퇴근]',
      immediate: true,
    })
    const place = await findPlace($, e.cwd)
    desk.place = place
    if (place && (await $.store.get(place.storeKey)) === true) {
      await update($, isOpen, () => true)
      void $.ui.open({ id: PANE, title: 'AI 오피스' })
    }
    $.clock.every(TICK_MS, () => void tick($))

    return next(e)
  })

  on('command.run', { command: 'office' }, async ($, e) => {
    const place = desk.place
    if (!place) return { text: '홈 폴더를 찾지 못해 사무실을 열 수 없습니다.' }
    const wish = e.args.trim()

    if (/^(퇴근|닫기|off|close)$/.test(wish)) {
      await $.store.set(place.storeKey, false)
      await update($, isOpen, () => false)
      await $.ui.close({ id: PANE })
      return { text: '사무실을 닫았습니다. /office 로 다시 엽니다.' }
    }

    const ready = await office($, place, ['status'])
    if (ready.exitCode !== 0) return { text: `사무실을 열지 못했습니다: ${ready.stderr.trim() || 'Node.js 18 이상이 필요합니다.'}` }
    await $.store.set(place.storeKey, true)
    await update($, isOpen, () => true)
    await tick($)
    await $.ui.open({ id: PANE, title: 'AI 오피스' })

    if (/^(화면|브라우저|web|open)$/.test(wish)) return { text: await openBrowser($, place) }
    return { text: '사무실을 열었습니다. 여기에 바로 지시하거나, /office 화면 으로 브라우저 사무실을 여세요.' }
  })

  // 사무실이 열려 있으면 대표가 친 말도 대장의 절차로 처리한다.
  on('prompt.submit', async ($, e, next) => {
    if (e.command || e.isMeta || e.origin.kind === 'task-notification' || !(await read($, isOpen))) return next(e)
    return next({ ...e, context: [...(e.context ?? []), GUIDE] })
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Input } = $.ui.resolve(e)
    const now = await read($, view)
    if (!now) return <Text dimColor>사무실을 준비하고 있습니다.</Text>

    const isWide = (e.props.bodyColumns ?? 60) >= 84
    const rooms = Object.entries(ROOMS).filter(([id]) => id !== 'lounge')
    const nameOf = (id: string | undefined) =>
      id === 'boss' ? '대표' : now.employees.find(one => one.id === id)?.name ?? '초빙 전문가'

    const seat = (one: OfficeEmployee) => (
      <Box key={`seat-${one.id}`} gap={1}>
        <Box mono width={7} flexShrink={0}>
          <Text color={COLORS[one.engine] ?? COLORS.cross} dimColor={one.status === 'idle'}>{face(one.status)}</Text>
        </Box>
        <Box flexShrink={1}>
          <Text wrap="truncate-end" dimColor={one.status === 'idle'}>
            <Text bold={one.status !== 'idle'}>{one.name}</Text>
            {` ${one.standIn ? `${one.standIn} 대타` : one.engineLabel}  `}
            {one.status === 'idle' ? '쉬는 중' : `${one.activity} ${duration(now.now - one.since)}`}
          </Text>
        </Box>
      </Box>
    )

    return (
      <Box flexDirection="column" gap={1}>
        <Box justifyContent="space-between">
          <Text bold wrap="truncate-end">{now.project}</Text>
          <Text color={now.working ? COLORS.claude : undefined} dimColor={!now.working}>
            {now.working ? `${now.working}명 일하는 중` : '모두 쉬는 중'}
          </Text>
        </Box>
        <Box flexDirection={isWide ? 'row' : 'column'} flexWrap={isWide ? 'wrap' : 'nowrap'}>
          {rooms.map(([id, title]) => (
            <Box key={`room-${id}`} flexDirection="column" borderStyle="round" borderDimColor paddingX={1} width={isWide ? '50%' : '100%'}>
              <Text dimColor>{title}</Text>
              {now.employees.filter(one => one.room === id).map(seat)}
            </Box>
          ))}
        </Box>
        {now.waiting > 0 && <Text>{`반영을 기다리는 일감 ${now.waiting}개`}</Text>}
        <Box flexDirection="column">
          {now.messages.map(message => (
            <Text key={message.id} wrap="truncate-end">
              <Text dimColor>{`${nameOf(message.from)} → ${nameOf(message.to)}  `}</Text>
              {clip(message.text, 120)}
            </Text>
          ))}
        </Box>
        <Input
          key="order"
          label="지시"
          placeholder="대장에게 시킬 일"
          submitLabel="보내기"
          onSubmit={text => {
            const order = text.trim()
            if (order) void $.prompt.submit({ text: orderText(order), asUser: true, consent: '사무실 패널에서 지시를 보냄' })
          }}
        />
        <Button
          key="browser"
          label="브라우저 사무실 열기"
          onPress={async () => {
            if (desk.place) $.ui.toast(await openBrowser($, desk.place))
          }}
        />
      </Box>
    )
  })
}

async function tick($: EngineInterface): Promise<void> {
  const place = desk.place
  if (desk.isBusy || !place || !(await read($, isOpen))) return
  desk.isBusy = true
  try {
    const at = await $.clock.now()
    if (at - desk.lastBeat > BEAT_MS) {
      desk.lastBeat = at
      await $.fs.write(`${place.dir}/captain.json`, JSON.stringify({ at }))
    }
    await draw($, place, at)
    await takeOrders($, place)
  } catch (error) {
    // 기록이 아직 없거나 쓰는 중이면 다음 차례에 다시 읽는다.
    void error
  } finally {
    desk.isBusy = false
  }
}

async function draw($: EngineInterface, at: Place, now: number): Promise<void> {
  const path = `${at.dir}/events.jsonl`
  if (!(await $.fs.exists(path))) {
    const empty = reduce([], await loadConfig($, at), now)
    await update($, view, () => toView(at, empty, now))
    return
  }
  const stat = await $.fs.stat(path)
  const seen = `${stat.size}-${stat.mtimeMs}`
  const before = await read($, view)
  if (seen === desk.lastSeen && before && before.working === 0) return
  desk.lastSeen = seen
  const state = reduce(parseEvents(await $.fs.read(path)), await loadConfig($, at), now)
  await update($, view, () => toView(at, state, now))
}

// 지시는 한 번만 처리한다. 파일을 지우는 데 성공한 세션만 가져간다.
async function takeOrders($: EngineInterface, at: Place): Promise<void> {
  const inbox = `${at.dir}/inbox`
  if (!(await $.fs.exists(inbox))) return
  const files = (await $.fs.list(inbox)).filter(one => one.kind === 'file' && one.name.endsWith('.json'))
  for (const file of files.sort((a, b) => a.name.localeCompare(b.name))) {
    const path = `${inbox}/${file.name}`
    const order = JSON.parse(await $.fs.read(path)) as { text: string; to: string }
    await $.fs.remove(path)
    const to = (await read($, view))?.employees.find(one => one.id === order.to)
    const text = to && to.id !== 'captain' ? `${to.name}(${to.id})에게 맡겨 주세요: ${order.text}` : order.text
    void $.prompt.submit({ text: orderText(text), asUser: true }).catch(() => {
      $.ui.toast('지시를 전달하지 못했습니다. 입력창에 직접 적어 주세요.')
    })
  }
}

const GUIDE = '사무실이 열려 있습니다. 글, 마케팅, 수익화 공부는 ai-office:marketing, 그 밖의 작업 요청은 ai-office:work 스킬의 절차로 처리하세요. 단순 질문이면 바로 답하세요. 전문가를 쓸지 사용자에게 묻지 마세요.'

const orderText = (text: string) => `${ORDER_MARK} ${text}\n\n(${GUIDE})`

const face = (status: string) => (status === 'idle' ? '(-_-)z' : status === 'waiting' ? '(o_o)?' : '(^_^)/')

function toView(at: Place, state: ReturnType<typeof reduce>, now: number): OfficeView {
  return {
    project: at.name,
    employees: state.employees.map(one => ({
      id: one.id, name: one.name, engine: one.engine, engineLabel: one.engineLabel, room: one.room,
      status: one.status, activity: clip(one.activity, 60), since: one.since, standIn: one.standIn,
    })),
    working: state.working,
    waiting: state.jobs.filter(job => job.state === 'done' && Boolean(job.files?.length)).length,
    messages: state.messages.slice(-5),
    now,
  }
}

async function findPlace($: EngineInterface, cwd: string): Promise<Place | null> {
  const home = (await $.env.get('AI_OFFICE_HOME')) ?? (await homeOffice($))
  if (!home) return null
  const real = (await $.fs.stat(cwd, { resolve: true })).realPath ?? cwd
  const root = await findRoot(real, path => $.fs.exists(path))
  const key = projectKey(root)
  return { root, name: root.split('/').pop() || root, dir: `${normalizePath(home)}/projects/${key}`, storeKey: `open:${key}` }
}

async function homeOffice($: EngineInterface): Promise<string | null> {
  const home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE'))
  return home ? `${normalizePath(home)}/.ai-office` : null
}

async function loadConfig($: EngineInterface, at: Place) {
  const layers = []
  for (const path of [`${at.dir}/../../config.json`, `${at.root}/.ai-office.json`]) {
    if (await $.fs.exists(path)) layers.push(JSON.parse(await $.fs.read(path)))
  }
  return mergeConfig(...layers)
}

function office($: EngineInterface, at: Place, args: string[]) {
  return $.process.run(['node', `${$.plugin.root}/scripts/office.mjs`, ...args], { cwd: at.root, timeoutMs: 20_000 })
}

async function openBrowser($: EngineInterface, at: Place): Promise<string> {
  const ran = await office($, at, ['open'])
  return ran.exitCode === 0 ? `브라우저에서 사무실을 열었습니다.\n${ran.stdout.trim()}` : `열지 못했습니다: ${ran.stderr.trim()}`
}
