// 시험 공통 준비: 가짜 AI CLI, 시험용 집과 저장소.
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { after, before, beforeEach } from 'node:test'
import { fileURLToPath } from 'node:url'

export const PLUGIN = dirname(dirname(fileURLToPath(import.meta.url)))
export const OFFICE = join(PLUGIN, 'scripts', 'office.mjs')
export const base = realpathSync(mkdtempSync(join(tmpdir(), 'office-test-')))
export const bin = join(base, 'bin')
export let home, repo, env

// 각 AI의 실제 출력 형식을 흉내 낸 가짜 CLI. 받은 인자와 환경을 남겨 확인한다.
const FAKE = {
  codex: `
    const dir = args[args.indexOf('-C') + 1]
    if (process.env.FAKE_CODEX === 'logout') { console.error('Error: Not logged in. Run \`codex login\`'); process.exit(1) }
    if (stdin.includes('# 답하는 방법')) {
      const last = stdin.split('# 지금 답할 말')[1]
      const say = process.env.FAKE_SAY ?? ''
      const text = stdin.includes('물어본 것의 답이 왔습니다') ? (say === 'loop' ? '하나 더요.\\n@SNS 담당 또 질문' : '마무리 답입니다.')
        : say === 'ask' || say === 'loop' ? '물어볼게요.\\n@SNS 담당 어떤 그림이 좋을까요?'
        : say === 'order' ? '초안을 준비할게요.\\n[일감] 제목 후보 5개를 만든다' : '블로그 작가: GPT 답장'
      return out({ type: 'item.completed', item: { type: 'agent_message', text } })
    }
    if (process.env.FAKE_CODEX === 'mute') return setTimeout(() => {}, 15000)
    if (process.env.FAKE_CODEX === 'hang') { out({ type: 'item.started', item: { type: 'reasoning' } }); setTimeout(() => {}, 15000); return }
    out({ type: 'item.started', item: { type: 'command_execution', command: 'ls' } })
    if (args.includes('workspace-write')) {
      fs.writeFileSync(path.join(dir, 'app.js'), 'console.log("고침")\\n')
      fs.writeFileSync(path.join(dir, '새 파일.txt'), '한글\\n')
      out({ type: 'item.completed', item: { type: 'file_change', changes: [{ path: 'app.js', kind: 'update' }] } })
    }
    const verdict = /리뷰할 변경|검토할 보고서/.test(stdin) ? '\\n판정: ' + (process.env.FAKE_VERDICT ?? '통과') : ''
    out({ type: 'item.completed', item: { type: 'agent_message', text: 'GPT 보고' + verdict } })`,
  muse: `
    const brief = fs.readFileSync(args[args.indexOf('--prompt-file') + 1], 'utf8')
    if (brief.includes('# 답하는 방법')) return out({ payload: { kind: 'run_terminal', terminal: 'completed', text: process.env.FAKE_SAY === 'loop' ? '저도 물을게요.\\n@블로그 작가 되묻기' : 'Muse 답장' } })
    out({ payload: { kind: 'run_output_delta', text: '부분' } })
    out({ payload: { kind: 'run_terminal', terminal: 'completed', text: 'Muse 보고 ' + (fs.readFileSync(args[args.indexOf('--prompt-file') + 1], 'utf8').includes('화면 개발자') ? '지시서 읽음' : '') } })`,
  opencode: `
    out({ type: 'tool_use', part: { tool: 'read', state: { input: { filePath: 'app.js' } } } })
    if (process.env.FAKE_QUIET) fs.writeFileSync('app.js', '// 조용히 고침\\n')
    else out({ type: 'text', part: { text: '피클 보고' } })`,
  agy: `
    if (args[0] === 'login') process.exit(process.env.FAKE_AGY === 'logout' ? 1 : 0)
    console.log('Gemini 보고'); console.log('판정: 통과')`,
  claude: `
    if (stdin.includes('접수 담당')) {
      const said = stdin.split('# 대표의 말')[1]
      const kind = said.includes('만들어') ? 'work' : 'talk'
      return out({ type: 'result', is_error: false, result: JSON.stringify({ kind, to: said.includes('다들') ? ['blog', 'sns', 'money', 'qa'] : ['blog'] }) })
    }
    if (stdin.includes('# 답하는 방법')) return out({ type: 'result', is_error: false, result: stdin.includes('여기서 마칩니다') ? '결론입니다.' : 'Claude 답장' })
    const edit = args.join(' ').includes('Read,Edit,Write')
    if (edit) fs.writeFileSync('app.js', 'console.log("대타")\\n')
    out({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Edit', input: { file_path: 'app.js' } }] } })
    out({ type: 'result', is_error: false, result: 'Claude 대타 보고\\n판정: 통과' })`,
}

before(() => {
  mkdirSync(bin)
  for (const [name, body] of Object.entries(FAKE)) {
    writeFileSync(join(bin, name), `#!${process.execPath}
const fs = require('fs'), path = require('path')
const args = process.argv.slice(2)
const out = value => console.log(JSON.stringify(value))
const list = dir => fs.readdirSync(dir, { recursive: true }).map(String).filter(one => !one.startsWith('.git/') && one !== '.git')
let stdin = ''
const wantsStdin = ${['codex', 'opencode', 'claude'].includes(name)}
const main = () => {
  fs.writeFileSync(process.env.FAKE_LOG + '.${name}.json', JSON.stringify({ args, stdin, cwd: process.cwd(), files: list(process.cwd()), env: process.env }))
  ;(() => {${body}})()
}
if (wantsStdin) { process.stdin.on('data', chunk => { stdin += chunk }); process.stdin.on('end', main) } else main()
`)
    chmodSync(join(bin, name), 0o755)
  }
})
after(() => rmSync(base, { recursive: true, force: true }))

beforeEach(() => {
  home = mkdtempSync(join(base, 'home-'))
  repo = mkdtempSync(join(base, 'repo-'))
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: repo })
  git('init', '-q')
  writeFileSync(join(repo, 'app.js'), 'console.log("원본")\n')
  writeFileSync(join(repo, '.gitignore'), 'ignored.log\n')
  writeFileSync(join(repo, 'AGENTS.md'), '# 규칙\n')
  mkdirSync(join(repo, 'src'))
  writeFileSync(join(repo, 'src', 'secret-plan.js'), '// 외부 유출 금지\n')
  writeFileSync(join(repo, '.env'), 'KEY=비밀\n')
  git('add', '-A')
  git('commit', '-qm', '시작')
  env = {
    ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, AI_OFFICE_HOME: home, FAKE_LOG: join(home, 'seen'),
    OPENAI_API_KEY: 'sk-should-not-leak', META_API_KEY: 'should-not-leak',
    // Windows에서 office.mjs가 기본 설치 위치의 진짜 AI CLI를 찾아 부르지 않게 한다.
    APPDATA: base, LOCALAPPDATA: base, USERPROFILE: base,
  }
  delete env.AI_OFFICE_CHILD
})

export function office(args, { input = '', extra = {} } = {}) {
  const out = spawnSync(process.execPath, [OFFICE, ...args], { cwd: repo, input, encoding: 'utf8', env: { ...env, ...extra } })
  return { code: out.status, text: out.stdout + out.stderr }
}
export const seen = name => JSON.parse(readFileSync(join(home, `seen.${name}.json`), 'utf8'))
export const jobId = text => text.match(/일감 (j\w+)/)[1]
export const read = path => readFileSync(join(repo, path), 'utf8')
export const project = () => join(home, 'projects', readdirSync(join(home, 'projects'))[0])
export const events = () => readFileSync(join(project(), 'events.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line))

