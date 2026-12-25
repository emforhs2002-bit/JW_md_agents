// AI 연결부. AI 하나가 객체 하나다. 새 AI는 여기에 하나 추가하고
// roster.mjs의 engines에 이름을 올리면 된다. (docs/DESIGN.md 5장)
//
//   bin       실행 파일 이름
//   login     로그인 안내
//   build     실행 인자. { dir, mode, model, promptFile, prompt } → { args, stdin?, env? }
//   read      출력 한 줄 → { activity?, text?, final?, error? }  (null이면 일반 글로 모은다)
//   check     doctor가 로그인 상태를 볼 때 쓰는 명령
//   checkFirst  로그인이 안 됐을 때 바로 끝나지 않고 기다리는 CLI면 true. 맡기기 전에 check를 먼저 돌린다
import { existsSync } from 'node:fs'
import { delimiter, extname, join } from 'node:path'
import { clip, describeTool, fileName } from './core.mjs'

// 구독으로만 쓰기로 했을 때 자식 프로세스에서 빼는 환경변수.
const API_KEYS = [
  'OPENAI_API_KEY', 'CODEX_API_KEY', 'META_API_KEY', 'MODEL_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY',
  'OPENCODE_API_KEY', 'OPENROUTER_API_KEY',
]

export const ENGINES = {
  gpt: {
    bin: 'codex',
    install: 'npm install -g @openai/codex',
    login: 'codex login  (ChatGPT 계정 선택)',
    check: ['login', 'status'],
    build: ({ dir, mode, model }) => ({
      args: [
        'exec', '--json', '--skip-git-repo-check', '--ephemeral',
        '-s', mode === 'write' ? 'workspace-write' : 'read-only',
        '-C', dir, ...(model ? ['-m', model] : []), '-',
      ],
      stdin: true,
    }),
    read(event) {
      const item = event.item
      if (event.type === 'turn.failed') return { error: event.error?.message ?? '실행 실패' }
      if (event.type === 'error') return { error: event.message }
      if (!item) return {}
      if (item.type === 'agent_message' && event.type === 'item.completed') return { final: item.text }
      if (item.type === 'command_execution') return { activity: `${clip(item.command, 24)} 실행 중` }
      if (item.type === 'file_change') return { activity: `${fileName(item.changes?.[0]?.path) || '파일'} 고치는 중` }
      if (item.type === 'web_search') return { activity: '웹 검색 중' }
      if (item.type === 'reasoning') return { activity: '생각하는 중' }
      return {}
    },
  },

  muse: {
    bin: 'muse',
    install: 'curl -fsSL https://dev.meta.ai/install.sh | bash   (Windows PowerShell: irm https://dev.meta.ai/install.ps1 | iex)',
    login: 'muse login',
    check: ['usage'],
    build: ({ dir, mode, model, promptFile }) => ({
      args: [
        'exec', '--json', '--disable-request-user-input', '--approval-mode', 'never', '--no-foreign-personal-context',
        ...(mode === 'write' ? [] : ['--disable-write']),
        '--workspace', dir, ...(model ? ['--model', model] : []), '--prompt-file', promptFile,
      ],
    }),
    read(event) {
      const payload = event.payload ?? {}
      if (payload.kind === 'run_output_delta') return { text: payload.text, activity: '답변 쓰는 중' }
      if (payload.kind === 'run_terminal') {
        return payload.terminal === 'completed'
          ? { final: payload.text }
          : { error: `실행이 끝나지 않음(${payload.terminal}): ${payload.text ?? ''}` }
      }
      const tool = payload.tool_name ?? payload.tool ?? payload.name
      return typeof tool === 'string' ? { activity: `${clip(tool, 20)} 사용 중` } : {}
    },
  },

  pickle: {
    bin: 'opencode',
    install: 'npm install -g opencode-ai',
    login: 'opencode auth login',
    check: ['auth', 'list'],
    build: ({ dir, mode, model }) => ({
      args: ['run', '--format', 'json', '--dir', dir, ...(model ? ['-m', model] : [])],
      stdin: true,
      env: {
        // 이 CLI에는 실행 격리가 없어 명령 실행과 복사본 밖 접근을 막는다.
        OPENCODE_CONFIG_CONTENT: JSON.stringify({
          share: 'disabled',
          permission: { edit: mode === 'write' ? 'allow' : 'deny', bash: 'deny', external_directory: 'deny' },
        }),
      },
    }),
    read(event) {
      if (event.type === 'error') return { error: event.error?.data?.message ?? event.error?.name ?? '실행 실패' }
      if (event.type === 'text') return { text: `${event.part?.text ?? ''}\n` }
      if (event.type === 'tool_use') {
        const input = event.part?.state?.input ?? {}
        const names = { read: 'Read', edit: 'Edit', write: 'Write', grep: 'Grep', glob: 'Glob', webfetch: 'WebFetch' }
        return { activity: describeTool(names[event.part?.tool] ?? '', { file_path: input.filePath ?? input.path }) }
      }
      return {}
    },
  },

  gemini: {
    // 개인 Google 계정은 Antigravity CLI(agy)로 로그인한다.
    bin: 'agy',
    install: 'https://antigravity.google/docs/cli/ 의 설치 안내',
    login: 'agy login',
    check: ['login', '--status'],
    checkFirst: true,
    build: ({ dir, model, prompt, promptFile }) => ({
      args: [
        ...(model ? ['--model', model] : []),
        '-p', prompt.length < 20_000 ? prompt : `${promptFile} 파일에 적힌 지시를 읽고 그대로 수행해 주세요.`,
      ],
      cwd: dir,
    }),
    read: null,
  },

  // API 키로 Gemini CLI를 쓰는 사람을 위한 연결. config에서 engines.gemini.via = "gemini-cli"
  'gemini-cli': {
    bin: 'gemini',
    keepKeys: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
    install: 'npm install -g @google/gemini-cli',
    login: 'GEMINI_API_KEY 설정',
    build: ({ mode, model }) => ({
      args: [
        '-o', 'stream-json', '--approval-mode', mode === 'write' ? 'auto_edit' : 'plan', '--skip-trust',
        ...(model ? ['-m', model] : []), '-p', '위에 적힌 지시를 그대로 수행해 주세요.',
      ],
      stdin: true,
    }),
    read(event) {
      if (event.type === 'message' && event.role === 'assistant') return { text: event.content }
      if (event.type === 'tool_use') return { activity: `${clip(event.tool_name, 20)} 사용 중` }
      if (event.type === 'result' && event.status === 'error') return { error: event.error?.message ?? '실행 실패' }
      return {}
    },
  },

  claude: {
    bin: 'claude',
    install: 'https://code.claude.com/docs',
    login: 'claude 를 실행해 로그인',
    build: ({ mode, model }) => ({
      args: [
        '-p', '--output-format', 'stream-json', '--verbose', '--no-session-persistence',
        '--restricted', '--strict-mcp-config', '--disable-slash-commands',
        '--tools', { write: 'Read,Edit,Write,Grep,Glob,WebSearch', none: '' }[mode] ?? 'Read,Grep,Glob,WebSearch',
        '--permission-mode', mode === 'write' ? 'acceptEdits' : 'dontAsk',
        '--allowedTools', 'Read,Grep,Glob,WebSearch',
        ...(model ? ['--model', model] : []),
      ],
      stdin: true,
      env: { CLAUDECODE: undefined },
    }),
    read(event) {
      if (event.type === 'assistant') {
        const tool = event.message?.content?.find?.(part => part.type === 'tool_use')
        return tool ? { activity: describeTool(tool.name, tool.input) } : {}
      }
      if (event.type === 'result') {
        return event.is_error ? { error: event.result ?? event.subtype ?? '실행 실패' } : { final: event.result }
      }
      return {}
    },
  },
}

export function resolveEngine(config, id) {
  const settings = config.engines[id]
  if (!settings) throw new Error(`설정에 없는 AI입니다: ${id}`)
  const adapter = ENGINES[settings.via ?? id]
  if (!adapter) throw new Error(`연결부가 없는 AI입니다: ${settings.via ?? id}`)
  if (settings.model && !/^[\w./:@-]{1,120}$/.test(settings.model)) throw new Error(`모델 이름이 올바르지 않습니다: ${settings.model}`)
  return { id, settings, adapter, path: findBin(settings.bin ?? adapter.bin) }
}

export function childEnv(config, adapter, extra = {}) {
  const env = { ...process.env, ...extra, AI_OFFICE_CHILD: '1', NO_COLOR: '1' }
  if (config.billing === 'subscription') {
    for (const key of API_KEYS) if (!adapter.keepKeys?.includes(key)) delete env[key]
  }
  for (const key of Object.keys(env)) if (env[key] === undefined) delete env[key]
  return env
}

export function findBin(name) {
  if (name.includes('/') || name.includes('\\')) return existsSync(name) ? name : null
  const endings = process.platform === 'win32' ? (process.env.PATHEXT ?? '.EXE;.CMD;.BAT').split(';') : ['']
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    if (!dir) continue
    for (const ending of endings) {
      const path = join(dir, name + ending.toLowerCase())
      if (existsSync(path)) return path
    }
  }
  return null
}

// npm으로 설치한 Windows 실행 파일(.cmd)은 셸을 거쳐야 한다.
// 셸을 거치는 인자는 따옴표로 감싸고, 셸이 해석할 글자가 있으면 거부한다.
export function command(path, args) {
  if (process.platform !== 'win32' || !['.cmd', '.bat'].includes(extname(path).toLowerCase())) {
    return { file: path, args, options: {} }
  }
  for (const arg of args) if (/["%!^&|<>\r\n]/.test(arg)) throw new Error(`Windows에서 넘길 수 없는 인자입니다: ${clip(arg, 40)}`)
  return { file: `"${path}"`, args: args.map(arg => `"${arg}"`), options: { shell: true } }
}

export function isLoginError(text) {
  return /not logged in|log ?in|unauthori[sz]ed|authenticat|credential|\b401\b|api key/i.test(text)
}
