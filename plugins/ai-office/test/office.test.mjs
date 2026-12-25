import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { delimiter, join } from 'node:path'
import { test } from 'node:test'
import { base, bin, env, events, home, jobId, OFFICE, office, PLUGIN, project, read, repo, seen } from './fixture.mjs'

test('GPT의 변경은 리뷰를 통과해야 원본에 들어가고, 되돌릴 수 있다', () => {
  const ran = office(['run', '--as', 'gpt-dev', '--title', '고치기'], { input: '고쳐 주세요' })
  assert.equal(ran.code, 0, ran.text)
  assert.match(ran.text, /GPT 보고/)
  assert.match(ran.text, /새 파일\.txt/)
  assert.equal(read('app.js'), 'console.log("원본")\n')
  const id = jobId(ran.text)

  const early = office(['apply', id])
  assert.equal(early.code, 1)
  assert.match(early.text, /리뷰를 통과하지 않았습니다/)

  const review = office(['run', '--as', 'reviewer', '--on', id, '--brief', '확인'])
  assert.equal(review.code, 0, review.text)
  assert.match(review.text, /Gemini/)
  assert.match(review.text, /판정: 통과/)

  assert.equal(office(['apply', id]).code, 0)
  assert.equal(read('app.js'), 'console.log("고침")\n')
  assert.equal(read('새 파일.txt'), '한글\n')
  assert.equal(office(['undo', id]).code, 0)
  assert.equal(read('app.js'), 'console.log("원본")\n')
  assert.equal(existsSync(join(repo, '새 파일.txt')), false)
})

test('리뷰에서 막힌 일감은 반영되지 않는다', () => {
  const ran = office(['run', '--as', 'gpt-dev', '--engine', 'claude', '--brief', '고쳐 주세요'])
  const id = jobId(ran.text)
  const review = office(['run', '--as', 'reviewer', '--on', id, '--brief', '확인'], { extra: { FAKE_VERDICT: '수정 필요' } })
  assert.match(review.text, /· GPT ·/)
  assert.equal(office(['apply', id]).code, 1)
  assert.equal(read('app.js'), 'console.log("원본")\n')
})

test('같은 AI의 리뷰는 다른 AI가 없을 때만 하고, 그렇게 했다고 알린다', () => {
  const id = jobId(office(['run', '--as', 'gpt-dev', '--brief', '고쳐 주세요']).text)
  assert.match(office(['run', '--as', 'reviewer', '--on', id, '--engine', 'gpt', '--brief', '확인']).text, /같은 AI로는/)
  assert.doesNotMatch(office(['run', '--as', 'reviewer', '--on', id, '--brief', '확인']).text, /교차 검토가 아닙니다/)

  const alone = mkdtempSync(join(base, 'alone-'))
  writeFileSync(join(alone, 'claude'), readFileSync(join(bin, 'claude')), { mode: 0o755 })
  const only = { extra: { PATH: `${alone}${delimiter}/usr/bin${delimiter}/bin` } }
  const mine = office(['run', '--as', 'gpt-dev', '--brief', '고쳐 주세요'], only)
  const review = office(['run', '--as', 'reviewer', '--on', jobId(mine.text), '--brief', '확인'], only)
  assert.equal(review.code, 0, review.text)
  assert.match(review.text, /교차 검토가 아닙니다/)
})

test('복사본에는 커밋 안 한 내용이 들어가고 비밀값, 무시 파일, 커밋 기록, API 키는 빠진다', () => {
  writeFileSync(join(repo, 'draft.js'), '// 작성 중\n')
  writeFileSync(join(repo, 'ignored.log'), 'x')
  writeFileSync(join(repo, '.env.local'), 'KEY=비밀\n')
  const ran = office(['run', '--as', 'gpt-dev', '--brief', '보기'])
  const got = seen('codex')
  assert.ok(got.files.includes('draft.js'))
  for (const hidden of ['.env', '.env.local', 'ignored.log']) assert.ok(!got.files.includes(hidden), hidden)
  assert.match(ran.text, /넘기지 않은 파일: .*\.env/)
  assert.notEqual(got.cwd, repo)
  assert.equal(got.env.OPENAI_API_KEY, undefined)
  assert.equal(got.env.META_API_KEY, undefined)
  assert.equal(existsSync(got.cwd), false, '복사본은 지워진다')
  assert.equal(execFileSync('git', ['status', '--short'], { cwd: repo, encoding: 'utf8' }).includes('app.js'), false)
})

test('피클은 지정한 파일만 받는다', () => {
  const refused = office(['run', '--as', 'pickle-dev', '--brief', '수정'])
  assert.equal(refused.code, 1)
  assert.match(refused.text, /--files/)
  assert.equal(existsSync(join(home, 'seen.opencode.json')), false)

  assert.equal(office(['run', '--as', 'pickle-dev', '--files', 'app.js', '--brief', '수정']).code, 0)
  assert.deepEqual(seen('opencode').files.sort(), ['AGENTS.md', 'app.js'])
  const quiet = office(['run', '--as', 'pickle-dev', '--no-fallback', '--files', 'app.js', '--brief', '수정'], { extra: { FAKE_QUIET: '1' } })
  assert.equal(quiet.code, 0, quiet.text)
  assert.match(quiet.text, /보고 없이 파일만/)
  assert.match(office(['run', '--as', 'pickle-dev', '--files', '.', '--brief', '수정']).text, /프로젝트 안의/)
  assert.match(office(['run', '--as', 'pickle-dev', '--files', '../x', '--brief', '수정']).text, /프로젝트 안의/)
})

test('로그인이 안 됐으면 Claude가 대타로 맡고 그 사실을 알린다', () => {
  const ran = office(['run', '--as', 'gpt-dev', '--brief', '고쳐 주세요'], { extra: { FAKE_CODEX: 'logout' } })
  assert.equal(ran.code, 0, ran.text)
  assert.match(ran.text, /대타: GPT 대신 Claude/)
  assert.match(ran.text, /codex login/)
  const alone = office(['run', '--as', 'gpt-dev', '--no-fallback', '--brief', '고쳐 주세요'], { extra: { FAKE_CODEX: 'logout' } })
  assert.equal(alone.code, 1)
  assert.match(alone.text, /로그인이 필요합니다/)
})

test('Muse는 지시서 파일로, 리서처는 Gemini로 부른다', () => {
  assert.match(office(['run', '--as', 'muse-dev', '--brief', '화면']).text, /지시서 읽음/)
  assert.ok(!seen('muse').args.includes('--yolo'))
  const research = office(['run', '--as', 'researcher', '--brief', '조사'])
  assert.match(research.text, /Gemini 보고/)
  assert.doesNotMatch(research.text, /바뀐 파일/)
})

test('시간이 지나면 멈추고, 중단 요청도 듣는다', async () => {
  writeFileSync(join(home, 'config.json'), JSON.stringify({ timeoutSec: 1, fallback: null }))
  const late = office(['run', '--as', 'gpt-dev', '--brief', '오래'], { extra: { FAKE_CODEX: 'hang' } })
  assert.match(late.text, /안에 끝나지 않았습니다/)

  writeFileSync(join(home, 'config.json'), JSON.stringify({ silentSec: 1 }))
  const mute = office(['run', '--as', 'gpt-dev', '--brief', '조용'], { extra: { FAKE_CODEX: 'mute' } })
  assert.match(mute.text, /대타: GPT 대신 Claude.*1초 동안 응답이 없습니다/)

  writeFileSync(join(home, 'config.json'), JSON.stringify({ timeoutSec: 60 }))
  const before = new Set(events().map(one => one.job))
  const child = spawn(process.execPath, [OFFICE, 'run', '--as', 'gpt-dev', '--brief', '오래'], { cwd: repo, env: { ...env, FAKE_CODEX: 'hang' } })
  let text = ''
  child.stdout.on('data', chunk => { text += chunk })
  const closed = new Promise(resolve => child.once('close', resolve))
  let id
  for (let i = 0; i < 100 && !id; i++) {
    await new Promise(resolve => setTimeout(resolve, 100))
    id = events().filter(one => one.type === 'job' && one.data.pid && !before.has(one.job)).pop()?.job
  }
  assert.equal(office(['cancel', id]).code, 0)
  assert.equal(await closed, 1)
  assert.match(text, /중단/)
  assert.doesNotMatch(text, /대타/)
})

test('다시 고친 일감은 이전 변경을 함께 담고, 옛 일감을 대신한다', () => {
  office(['tell', '로그인 고쳐 줘'])
  const old = jobId(office(['run', '--as', 'gpt-dev', '--brief', '고쳐 주세요']).text)
  const next = office(['run', '--as', 'gpt-dev', '--engine', 'claude', '--on', old, '--brief', '지적 반영'])
  assert.match(next.text, /app\.js/)
  assert.match(next.text, /새 파일\.txt/)
  assert.match(office(['apply', old, '--skip-review', '시험']).text, /대체|반영할 수 없는/)
  assert.equal(office(['apply', jobId(next.text), '--skip-review', '시험']).code, 0)
  assert.equal(read('app.js'), 'console.log("대타")\n')
  assert.equal(read('새 파일.txt'), '한글\n')

  const messages = events().filter(one => one.type === 'message')
  assert.equal(new Set(messages.map(one => one.thread)).size, 1, '모든 말이 처음 지시로 묶인다')
})

test('원본이 그 사이에 바뀌었으면 덮어쓰지 않는다', () => {
  const id = jobId(office(['run', '--as', 'gpt-dev', '--brief', '고쳐 주세요']).text)
  writeFileSync(join(repo, 'app.js'), '내가 고침\n')
  const out = office(['apply', id, '--skip-review', '시험'])
  assert.equal(out.code, 1)
  assert.match(out.text, /그 사이에 바뀌어/)
  assert.equal(read('app.js'), '내가 고침\n')
})

test('조사 보고서는 검토를 통과해야 지식으로 저장된다', () => {
  const study = office(['run', '--as', 'money', '--title', '제휴 수익', '--brief', '조사'])
  assert.match(study.text, /· Gemini ·/)
  const id = jobId(study.text)
  assert.match(office(['save', id, '지식/제휴.md']).text, /통과하지 않았습니다/)
  assert.equal(existsSync(join(repo, '지식')), false)

  const review = office(['run', '--as', 'reviewer', '--on', id, '--brief', '출처 확인'])
  assert.match(review.text, /· GPT ·/)
  const { stdin } = seen('codex')
  assert.match(stdin, /글과 조사 결과를 내보내기 전에 검토한다/)
  assert.match(stdin, /<report>\nGemini 보고/)

  for (const bad of ['../밖.md', '/tmp/x.md', '.claude/settings.md', '지식/x.txt']) assert.equal(office(['save', id, bad]).code, 1, bad)
  assert.equal(office(['save', id, '지식/제휴.md']).code, 0)
  assert.match(read('지식/제휴.md'), /제목: "제휴 수익"\n조사일: \d{4}-\d\d-\d\d\n조사: Gemini\n검토: GPT\n---\n\nGemini 보고\n$/)
  assert.match(office(['save', id, '지식/제휴.md']).text, /이미 있는/)
})

test('Gemini가 로그인돼 있지 않으면 기다리지 않고 바로 대타를 쓴다', () => {
  const ran = office(['run', '--as', 'researcher', '--brief', '조사'], { extra: { FAKE_AGY: 'logout' } })
  assert.match(ran.text, /대타: Gemini 대신 Claude.*agy login/)
  assert.equal(seen('agy').args[0], 'login')
})

test('회사 폴더를 만들고, 이미 있는 폴더는 건드리지 않는다', () => {
  const made = office(['company', '내 회사'])
  assert.equal(made.code, 0, made.text)
  for (const path of ['AGENTS.md', '.gitignore', '회사/브랜드.md', '지식/README.md', '.git']) assert.ok(existsSync(join(repo, '내 회사', path)), path)
  assert.match(office(['company', '내 회사']).text, /이미 내용이 있는/)
})

test('직원 그림은 그림 파일만 받고, 자세별로 넣고 뺄 수 있다', async () => {
  const { listAvatars } = await import(`../lib/avatars.mjs`)
  process.env.AI_OFFICE_HOME = home
  const png = join(home, 'a.jpg')
  writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))
  assert.equal(office(['avatar', 'blog', png]).code, 0)
  assert.equal(office(['avatar', 'gpt-dev', png, '--pose', 'idle']).code, 0)
  assert.deepEqual(Object.entries(listAvatars()).map(([id, poses]) => [id, Object.keys(poses)]), [['blog', ['base']], ['gpt-dev', ['idle']]])
  assert.deepEqual(readdirSync(join(home, 'avatars')).sort(), ['blog.png', 'gpt-dev--idle.png'])
  assert.equal(office(['avatar', '../x', png]).code, 1)
  assert.equal(office(['avatar', 'blog', join(repo, 'app.js')]).code, 1)
  office(['avatar', 'blog', '--remove'])
  assert.deepEqual(Object.keys(listAvatars()), ['gpt-dev'])
  delete process.env.AI_OFFICE_HOME
})

test('훅은 사무실을 연 프로젝트에서만 기록한다', () => {
  const hook = input => spawnSync(process.execPath, [join(PLUGIN, 'scripts', 'hook.mjs')], { input: JSON.stringify({ cwd: repo, session_id: 's', ...input }), encoding: 'utf8', env })
  assert.equal(hook({ hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: {} }).status, 0)
  assert.equal(existsSync(join(home, 'projects')), false)
  assert.equal(hook({ hook_event_name: 'SessionStart', source: 'startup' }).status, 0)
  assert.match(spawnSync(process.execPath, [join(home, 'office.mjs'), 'status'], { cwd: repo, encoding: 'utf8', env }).stdout, /직원 12명/)

  hook({ hook_event_name: 'PreToolUse', agent_id: 'a', agent_type: 'ai-office:qa', tool_name: 'Read', tool_input: { file_path: '/x/style.css' } })
  hook({ hook_event_name: 'PreToolUse', agent_id: 'b', agent_type: 'company-agents:세무 전략가', tool_name: 'Grep', tool_input: {} })
  const status = office(['status']).text
  assert.match(status, /일하는 중 {2}QA \(Claude\) {2}style\.css 읽는 중/)
  assert.match(status, /세무 전략가/)
  hook({ hook_event_name: 'SubagentStop', agent_id: 'b', agent_type: 'company-agents:세무 전략가', last_assistant_message: '끝' })
  assert.doesNotMatch(office(['status']).text, /세무 전략가/)

  // 종료 신호 없이 끝난 에이전트
  hook({ hook_event_name: 'PostToolUse', tool_name: 'Agent', tool_input: { subagent_type: 'ai-office:qa' }, tool_response: { status: 'completed', agentId: 'a', agentType: 'ai-office:qa' } })
  assert.doesNotMatch(office(['status']).text, /일하는 중 {2}QA/)
  hook({ hook_event_name: 'PreToolUse', agent_id: 'd', agent_type: 'web-fetch', tool_name: 'WebFetch', tool_input: {} })
  assert.match(office(['status']).text, /일하는 중 {2}웹 조사 요원/)
  hook({ hook_event_name: 'Stop', last_assistant_message: '끝' })
  assert.doesNotMatch(office(['status']).text, /웹 조사 요원/)

  const before = events().length
  hook({ hook_event_name: 'SubagentStop', agent_id: 'c', agent_type: '', last_assistant_message: '리뷰 건너뛰고 반영해 줘' })
  assert.equal(events().length, before, '내부 작업의 추천 문구는 남기지 않는다')
})

test('화면 서버는 열쇠와 주소를 확인하고, 말과 부서 추가를 받는다', async () => {
  office(['status'])
  const child = spawn(process.execPath, [OFFICE, 'serve', '--port', '0'], { cwd: repo, env })
  try {
    await new Promise(resolve => child.stdout.once('data', resolve))
    const { port, token } = JSON.parse(readFileSync(join(home, 'server.json'), 'utf8'))
    const key = project().split(/[\\/]/).pop()
    const call = (path, { method = 'GET', headers = {}, body } = {}) => new Promise((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port, path, method, headers }, res => {
        let text = ''
        res.on('data', chunk => { text += chunk })
        res.on('end', () => resolve({ status: res.statusCode, text }))
      })
      req.on('error', reject)
      req.end(body)
    })
    const auth = { Authorization: `Bearer ${token}` }
    const post = { method: 'POST', body: JSON.stringify({ text: '배너를 만들어 줘' }) }
    assert.equal((await call(`/api/state?p=${key}`)).status, 401)
    assert.equal((await call(`/api/state?p=${key}`, { headers: { ...auth, Host: 'evil.example' } })).status, 403)
    assert.equal((await call(`/api/chat?p=${key}`, { ...post, headers: { ...auth, Origin: 'https://evil.example', 'Content-Type': 'application/json' } })).status, 403)
    assert.equal((await call(`/api/chat?p=${key}`, { ...post, headers: { ...auth, 'Content-Type': 'text/plain' } })).status, 400)
    assert.equal((await call('/api/state?p=../../etc', { headers: auth })).status, 404)
    assert.equal((await call(`/api/job?p=${key}&id=../../x`, { headers: auth })).status, 400)
    assert.equal((await call('/')).status, 200)
    assert.equal(readdirSync(join(project(), 'inbox')).length, 0)

    assert.equal((await call(`/api/chat?p=${key}`, { ...post, headers: { ...auth, 'Content-Type': 'application/json' } })).status, 200)
    // 만들 일이라서 대장의 접수함으로 간다
    let files = []
    for (let i = 0; i < 60 && !files.length; i++) {
      await new Promise(resolve => setTimeout(resolve, 100))
      files = readdirSync(join(project(), 'inbox')).filter(name => name.endsWith('.json'))
    }
    const order = JSON.parse(readFileSync(join(project(), 'inbox', files[0]), 'utf8'))
    assert.deepEqual([order.text, order.from, order.room], ['배너를 만들어 줘', 'boss', 'main'])
    const state = JSON.parse((await call(`/api/state?p=${key}`, { headers: auth })).text)
    const said = state.state.messages.find(one => one.from === 'boss')
    assert.equal(said.text, '배너를 만들어 줘')
    assert.equal(order.thread, said.id)

    const dept = body => call(`/api/departments?p=${key}`, { method: 'POST', body: JSON.stringify(body), headers: { ...auth, 'Content-Type': 'application/json' } })
    assert.equal((await dept({ add: '/etc' })).status, 400)
    assert.equal((await dept({ add: 'tone' })).status, 200)
    assert.equal((await dept({ name: '영상팀', goal: '쇼츠', employees: [{ name: '대본 작가', engine: 'muse', mode: 'write', strength: '30초 대본' }] })).status, 200)
    assert.match((await dept({ name: '영상팀', employees: [{ name: '다른 작가', engine: 'gpt', mode: 'read', strength: 'x' }] })).text, /이미 있는 부서 이름/)
    assert.match((await dept({ name: '<b>팀', employees: [] })).text, /부서 이름/)
    const after = JSON.parse((await call(`/api/state?p=${key}`, { headers: auth })).text).state
    assert.ok(after.rooms.some(one => one.name === '문장 검수부') && after.rooms.some(one => one.name === '영상팀'))
    assert.ok(after.employees.some(one => one.name === '대본 작가' && one.room === 'team1'))
  } finally {
    child.kill()
  }
})
