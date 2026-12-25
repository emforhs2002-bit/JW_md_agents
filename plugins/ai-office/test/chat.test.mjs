import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { findMentions, readReply } from '../lib/chat.mjs'
import { DEFAULT_CONFIG } from '../lib/roster.mjs'
import { checkTone, compareFacts } from '../lib/tone.mjs'
import { events, home, jobId, office, project, read, repo, seen } from './fixture.mjs'

const said = () => events().filter(one => one.type === 'message').map(one => [one.from, one.text])
const inbox = () => readdirSync(join(project(), 'inbox')).map(name => JSON.parse(readFileSync(join(project(), 'inbox', name), 'utf8')))

test('@로 부른 직원이 답하고, 앞에 붙인 이름은 뗀다', () => {
  const out = office(['chat', '@블로그 작가 제목 어때요?'])
  assert.equal(out.code, 0, out.text)
  assert.deepEqual(said(), [['boss', '@블로그 작가 제목 어때요?'], ['blog', 'GPT 답장']])
  assert.equal(existsSync(join(home, 'seen.claude.json')), false, '부른 사람이 있으면 고르는 단계를 거치지 않는다')
  assert.equal(seen('codex').args[seen('codex').args.indexOf('-s') + 1], 'read-only')
})

test('부르지 않으면 맞는 직원을 고르고, 여러 의견은 세 명까지 답한다', () => {
  office(['chat', '제목 어때요?'])
  assert.deepEqual(said().at(-1), ['blog', 'GPT 답장'])
  office(['chat', '다들 어떻게 생각해요?'])
  assert.deepEqual(said().slice(-3).map(([from]) => from).sort(), ['blog', 'money', 'sns'])
})

test('직원이 다른 직원에게 묻고, 답을 받아 마무리한다', () => {
  office(['chat', '@블로그 작가 표지 정해 주세요'], { extra: { FAKE_SAY: 'ask' } })
  assert.deepEqual(said().slice(1).map(([from]) => from), ['blog', 'sns', 'blog'])
  assert.equal(said().at(-1)[1], '마무리 답입니다.')
})

test('직원끼리 끝없이 묻지 않고, 한도를 넘으면 대장이 결론을 낸다', () => {
  writeFileSync(join(home, 'config.json'), JSON.stringify({ chat: { maxReplies: 4 } }))
  office(['chat', '@블로그 작가 표지 정해 주세요'], { extra: { FAKE_SAY: 'loop' } })
  const talk = said().slice(1)
  assert.equal(talk.filter(([from]) => from !== 'captain').length, 4)
  assert.deepEqual(talk.at(-1), ['captain', '결론입니다.'])
})

test('만들 일은 대장에게 넘기고, 직원의 제안은 대표의 말과 구분한다', () => {
  office(['chat', '배너를 만들어 줘'])
  assert.deepEqual(inbox().map(one => [one.from, one.text]), [['boss', '배너를 만들어 줘']])
  assert.match(said().at(-1)[1], /접수함에 넣었습니다/)

  const out = office(['chat', '@블로그 작가 제목 후보 뽑아 줘'], { extra: { FAKE_SAY: 'order' } })
  assert.match(out.text, /대장에게: 제목 후보 5개를 만든다/)
  const order = inbox().find(one => one.from === 'blog')
  assert.deepEqual([order.text, order.asked, order.reply], ['제목 후보 5개를 만든다', '@블로그 작가 제목 후보 뽑아 줘', '초안을 준비할게요.'])
  const reply = events().find(one => one.type === 'message' && one.from === 'blog')
  assert.equal(reply.text, '초안을 준비할게요.')
  assert.equal(order.thread, reply.thread)
})

test('대장이 지시를 집어 들면 이어지는 일감이 그 방에 남는다', async () => {
  office(['chat', '--room', 'dept:mkt', '배너를 만들어 줘'])
  const [order] = inbox()
  const { spawnSync } = await import('node:child_process')
  const { env, PLUGIN } = await import('./fixture.mjs')
  const hook = input => spawnSync(process.execPath, [join(PLUGIN, 'scripts', 'hook.mjs')], { input: JSON.stringify({ cwd: repo, session_id: 's', ...input }), encoding: 'utf8', env })
  hook({ hook_event_name: 'UserPromptSubmit', prompt: `[AI 오피스 대표의 지시] 배너를 만들어 줘\n\n(안내 지시 번호: ${order.thread})` })
  office(['run', '--as', 'muse-dev', '--title', '배너', '--brief', '배너'])
  hook({ hook_event_name: 'Stop', last_assistant_message: '배너를 만들었습니다.\n확인해 주세요.' })
  const later = events().filter(one => one.type === 'message' && ['captain', 'muse-dev'].includes(one.from))
  assert.ok(later.length >= 3)
  assert.ok(later.every(one => one.room === 'dept:mkt' && one.thread === order.thread), JSON.stringify(later))
  assert.equal(later.at(-1).text, '배너를 만들었습니다.\n확인해 주세요.')

  // 직원의 제안은 앞에 안내문이 붙어 와도 대표의 말로 남기지 않는다
  const count = said().length
  hook({ hook_event_name: 'UserPromptSubmit', prompt: `The ai-office plugin sent a message:\n[AI 오피스 단톡방에서 블로그 작가가 넘긴 일]\n글 쓰기\n\n(안내 지시 번호: ${order.thread})` })
  assert.equal(said().length, count)

  // 패널에서 보낸 말은 안내를 떼고 남긴다
  hook({ hook_event_name: 'UserPromptSubmit', prompt: '[AI 오피스 대표의 지시] 직접 한 말\n\n(사무실이 열려 있습니다. 안내)' })
  assert.deepEqual(said().at(-1), ['boss', '직접 한 말'])
})

test('피클에게는 앞선 대화와 회사 파일을 넘기지 않는다', () => {
  office(['chat', '@블로그 작가 비밀 계획은 1234예요'])
  office(['chat', '@보조 개발자 안녕하세요'])
  const { stdin, files } = seen('opencode')
  assert.doesNotMatch(stdin, /1234/)
  assert.deepEqual(files.filter(name => name !== 'chat.md'), [])
})

test('하루 한도를 넘으면 부르지 않고 알린다. 그만이라고 하면 멈춘다', () => {
  writeFileSync(join(home, 'config.json'), JSON.stringify({ chat: { dailyLimit: 1 }, fallback: null }))
  office(['chat', '@블로그 작가 하나'])
  office(['chat', '@블로그 작가 둘'])
  assert.match(said().at(-1)[1], /오늘 단톡방 한도\(1번\)/)
  office(['chat', '그만!'])
  assert.deepEqual(said().at(-1), ['office', '오가던 대화를 멈췄습니다.'])
})

test('이름이 겹치거나 붙여 써도 부른 직원을 알아듣는다', () => {
  assert.deepEqual(findMentions('@블로그작가, @SNS 담당 봐 주세요', DEFAULT_CONFIG), ['blog', 'sns'])
  assert.deepEqual(findMentions('메일은 me@blog.com 이에요', DEFAULT_CONFIG), [])
  const blog = DEFAULT_CONFIG.employees.find(one => one.id === 'blog')
  assert.deepEqual(readReply('블로그 작가: 좋아요\n\n**[일감]** 글을 쓴다', blog, DEFAULT_CONFIG), { text: '좋아요', order: '글을 쓴다', mentions: [] })
})

test('문장 검수부를 추가하면 콘텐츠 글은 검수까지 통과해야 반영된다', () => {
  writeFileSync(join(repo, 'app.js'), '원본\n')
  assert.match(office(['dept', 'add', 'tone']).text, /콘텐츠\/ 의 파일은 이 부서의 검수/)
  assert.match(office(['dept', 'add', 'tone']).text, /이미 있는/)

  // 가짜 GPT는 app.js를 고친다. 그 자리를 검수 대상으로 바꿔 관문을 확인한다.
  const path = join(home, 'departments', 'tone', 'department.json')
  const dept = JSON.parse(readFileSync(path, 'utf8'))
  dept.employees[0].gate = ['app']
  writeFileSync(path, JSON.stringify(dept))
  const id = jobId(office(['run', '--as', 'blog', '--brief', '글']).text)
  assert.equal(office(['run', '--as', 'reviewer', '--on', id, '--brief', '확인']).code, 0)
  assert.match(office(['apply', id]).text, /문장 검수관의 검수를 통과하지 않았습니다\(검수 전\)/)
  assert.equal(office(['run', '--as', 'tone-checker', '--on', id, '--brief', '검수']).code, 0)

  // 문장만 고친 일감은 사실 검토를 이어받고 문장 검수만 다시 거친다
  const polished = jobId(office(['run', '--as', 'tone-editor', '--on', id, '--brief', '윤문']).text)
  assert.match(office(['apply', polished]).text, /문장 검수관의 검수를 통과하지 않았습니다\(검수 전\)/)
  assert.equal(office(['run', '--as', 'tone-checker', '--on', polished, '--brief', '검수']).code, 0)
  const last = office(['apply', polished])
  assert.equal(last.code, 0, last.text)

  office(['dept', 'remove', 'tone'])
  assert.doesNotMatch(office(['status']).text, /문장 검수관/)
})

test('참고 지침은 복사본에 놓되 변경분에는 넣지 않는다', () => {
  const ran = office(['run', '--as', 'blog', '--brief', '글'])
  assert.ok(seen('codex').files.includes('.office-ref/copywriting.md'))
  assert.doesNotMatch(ran.text, /office-ref/)
})

test('잘못된 부서는 아무것도 바꾸지 않고 거절한다', () => {
  const make = (name, dept, guide = '- 규칙') => {
    const folder = join(home, name)
    mkdirSync(folder)
    writeFileSync(join(folder, 'department.json'), JSON.stringify(dept))
    writeFileSync(join(folder, 'a.md'), guide)
    return folder
  }
  const good = { id: 'video', name: '영상팀', employees: [{ id: 'script', name: '대본 작가', engine: 'muse', mode: 'write', strength: '대본', guide: 'a.md' }] }
  const person = change => ({ ...good, employees: [{ ...good.employees[0], ...change }] })
  const cases = { a: { ...good, id: '../x' }, b: { ...good, id: 'mkt' }, c: person({ id: 'blog' }), d: person({ engine: 'none' }), e: person({ guide: '../../etc/passwd.md' }), f: person({ gate: ['콘텐츠/'] }), g: person({ refs: ['../x.md'] }), h: { ...good, employees: [] } }
  for (const [name, dept] of Object.entries(cases)) assert.equal(office(['dept', 'add', make(name, dept)]).code, 1, name)
  assert.equal(existsSync(join(home, 'departments')) && readdirSync(join(home, 'departments')).length > 0, false)
  assert.equal(office(['dept', 'add', make('ok', good)]).code, 0)
  office(['chat', '@대본 작가 안녕하세요'])
  assert.deepEqual(said().at(-1), ['script', 'Muse 답장'])
  assert.equal(read('AGENTS.md'), '# 규칙\n')
})

test('문장 점검은 되풀이되는 말투를 찾고, 자연스러운 글은 건드리지 않는다', () => {
  const bad = checkTone('요즘 AI에 관심이 많습니다. 이 기능의 장점은 설치가 간편합니다. 이를 통해 시간을 줄입니다. 이를 바탕으로 일합니다.')
  assert.deepEqual(bad.map(one => one.name).sort(), ['어디에나 붙는 도입', '접착제 같은 이음말', '주어와 서술어가 안 맞을 수 있음'].sort())
  assert.deepEqual(checkTone('회의록 아래에 이 문장을 넣으세요. 가장 큰 장점은 설치가 간편하다는 점입니다.\n\n> 이를 통해 이를 통해\n\n```\n이를 통해 이를 통해\n```\n산 건 카메라가 아니라 삼각대였어요.'), [])
  assert.deepEqual(compareFacts('3월 15일까지 12건 처리 예정', '3월 15일까지 13건 처리'), [
    { name: '숫자', removed: ['12건'], added: ['13건'] },
    { name: '단정의 세기', removed: ['예정'], added: [] },
  ])
})

test('대장이 말을 전하는 직원은 대표만 부를 수 있고, 그 이름으로는 대장만 말을 남긴다', () => {
  const muse = { id: 'relay', name: '전달이', engine: 'muse', kind: 'subagent', relay: true, room: 'mkt', strength: '크롬으로 말을 전함' }
  writeFileSync(join(home, 'config.json'), JSON.stringify({ employees: [muse] }))
  const out = office(['chat', '@전달이 요즘 인스타 어때?'])
  assert.equal(out.code, 0, out.text)
  assert.deepEqual(inbox().map(one => [one.from, one.text]), [['boss', '[전달이에게 전하기] @전달이 요즘 인스타 어때?']])
  assert.equal(said().some(([from]) => from === 'relay'), false, 'AI가 전달 직원의 답을 지어내지 않는다')

  const config = { ...DEFAULT_CONFIG, employees: [...DEFAULT_CONFIG.employees, muse] }
  assert.deepEqual(readReply('물어볼게요.\n@전달이 어때요?', { id: 'blog', name: '블로그 작가' }, config).mentions, [])

  assert.equal(office(['say', '--as', 'relay', '잘 되고 있어요']).code, 0)
  assert.deepEqual(said().at(-1), ['relay', '잘 되고 있어요'])
  assert.notEqual(office(['say', '--as', 'blog', '지어낸 말']).code, 0)
})
