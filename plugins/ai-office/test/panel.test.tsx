import { expect, test } from 'claude-code/testing'

const PANE = {
  plugin: 'ai-office',
  component: 'Pane',
  requestId: 'ai-office',
  props: {
    title: 'AI 오피스', isFocused: false, bodyColumns: 60, placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 }, view: {},
  },
} as const

const view = {
  project: 'shop', working: 1, waiting: 2, now: 65_000,
  employees: [
    { id: 'captain', name: '대장', engine: 'claude', engineLabel: 'Claude', room: 'front', status: 'idle', activity: '', since: 0, standIn: null },
    { id: 'gpt-dev', name: '메인 개발자', engine: 'gpt', engineLabel: 'GPT', room: 'dev', status: 'working', activity: 'login.ts 고치는 중', since: 0, standIn: 'Claude' },
  ],
  messages: [{ id: 'e1', at: 1, from: 'boss', to: 'captain', text: '로그인 고쳐 줘', kind: 'order' }],
}

test('직원의 상태와 대화를 모든 화면에 그린다', async ($, on) => {
  on('state.get', (_, e) => ({ value: { value: e.key === 'view' ? { shape: 'view-1', value: view } : true, version: 1 } }))
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ type: 'Text', text: /메인 개발자.*Claude 대타.*login\.ts 고치는 중 1분 5초/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /대표 → 대장.*로그인 고쳐 줘/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /일감 2개/ })).toBeDefined()
    await ui.unmount()
  }
})

test('패널의 지시는 이 대화로 들어간다', async ($, on) => {
  const sent: string[] = []
  on('state.get', (_, e) => ({ value: { value: e.key === 'view' ? { shape: 'view-1', value: view } : true, version: 1 } }))
  on('prompt.submit', (_, e) => {
    sent.push(e.text)
    return { text: e.text }
  })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.input({ key: 'order', text: '  배너 바꿔 줘 ' })
  await ui.input({ key: 'order', text: '   ' })
  expect(sent.length).toBe(1)
  expect(sent[0]?.startsWith('[AI 오피스 지시창] 배너 바꿔 줘')).toBe(true)
  await ui.unmount()
})
