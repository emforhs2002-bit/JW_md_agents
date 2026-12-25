// 격리 복사본. 외부 AI는 원본 폴더가 아니라 여기서 만든 복사본에서만 일한다.
// - 지금 작업 중인(커밋 안 한) 내용까지 복사한다.
// - .gitignore에 걸린 파일과 비밀값으로 보이는 파일은 빼고 복사한다.
// - 커밋 기록은 넘기지 않는다. (예전 커밋에 남은 비밀값이 새지 않게)
import { spawnSync } from 'node:child_process'
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

const SECRET = [
  /(^|\/)\.env($|\.(?!example$|sample$|template$))/i,
  /\.(pem|key|p12|pfx|jks|keystore|ppk)$/i,
  /(^|\/)id_(rsa|dsa|ecdsa|ed25519)(\.|$)/i,
  /(^|\/)(credentials|secrets?|service[-_]?account[^/]*)\.(json|ya?ml|toml|ini)$/i,
  /(^|\/)\.(npmrc|netrc|pypirc)$/i,
  /(^|\/)\.(aws|ssh|gnupg)\//i,
]

export const isSecretPath = path => SECRET.some(pattern => pattern.test(path))

function git(cwd, args, { input, env, ok = false } = {}) {
  const out = spawnSync('git', ['-c', 'core.autocrlf=false', '-c', 'core.quotePath=false', ...args], {
    cwd, input, env: { ...process.env, ...env }, maxBuffer: 256 * 1024 * 1024, windowsHide: true,
  })
  if (out.error) throw new Error(out.error.code === 'ENOENT' ? 'git이 설치돼 있지 않습니다.' : out.error.message)
  if (out.status !== 0 && !ok) throw new Error(`git ${args[0]} 실패: ${out.stderr.toString().trim().slice(0, 600)}`)
  return out
}

const ME = ['-c', 'user.name=ai-office', '-c', 'user.email=ai-office@localhost', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null']

export function requireRepo(root) {
  if (!existsSync(join(root, '.git'))) {
    throw new Error(`${root} 는 git 저장소가 아닙니다. 되돌릴 수 있어야 맡길 수 있으니 먼저 git init 을 실행해 주세요.`)
  }
}

// files가 있으면 그 파일(폴더)과 AGENTS.md만 넣는다.
export function makeCopy(root, { files = null, patch = null } = {}) {
  requireRepo(root)
  const base = mkdtempSync(join(tmpdir(), 'ai-office-'))
  const dir = join(base, 'work')
  mkdirSync(dir)
  try {
    const env = { GIT_INDEX_FILE: join(base, 'index') }
    if (git(root, ['rev-parse', '-q', '--verify', 'HEAD'], { ok: true }).status === 0) git(root, ['read-tree', 'HEAD'], { env })
    git(root, ['add', '-A'], { env })
    const all = git(root, ['ls-files', '-z'], { env }).stdout.toString().split('\0').filter(Boolean)

    const wanted = files?.map(cleanPath)
    // 새로 만들 파일은 아직 없는 것이 정상이므로 오류가 아니라 알림으로 둔다.
    const missing = wanted?.filter(want => !all.some(path => path === want || path.startsWith(`${want}/`))) ?? []
    const secrets = all.filter(isSecretPath)
    const drop = all.filter(path => isSecretPath(path)
      || (wanted && path !== 'AGENTS.md' && !wanted.some(want => path === want || path.startsWith(`${want}/`))))
    if (drop.length) git(root, ['update-index', '--force-remove', '-z', '--stdin'], { env, input: `${drop.join('\0')}\0` })
    // 심볼릭 링크는 일반 파일로 풀어, 링크를 따라 원본이 바뀌는 일을 막는다.
    git(root, ['-c', 'core.symlinks=false', 'checkout-index', '-a', '-f', `--prefix=${dir.replace(/\\/g, '/')}/`], { env })

    git(dir, ['init', '-q'])
    git(dir, ['add', '-A', '-f'])
    git(dir, [...ME, 'commit', '-q', '--allow-empty', '--no-verify', '-m', '맡긴 시점의 상태'])
    if (patch) git(dir, ['apply', '--binary', '--whitespace=nowarn', '-'], { input: patch })
    const count = all.length - drop.length
    return { base, dir, count, secrets, missing, remove: () => rmSync(base, { recursive: true, force: true, maxRetries: 3 }) }
  } catch (error) {
    rmSync(base, { recursive: true, force: true, maxRetries: 3 })
    throw error
  }
}

function cleanPath(path) {
  const out = path.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '')
  if (!out || out === '.' || out.startsWith('/') || /^[A-Za-z]:/.test(out) || out.split('/').includes('..')) {
    throw new Error(`--files 에는 프로젝트 안의 파일이나 폴더를 적어 주세요: ${path}`)
  }
  return out
}

// 복사본에서 바뀐 내용을 변경분으로 꺼낸다.
export function takeChanges(dir) {
  git(dir, ['add', '-A'])
  const patch = git(dir, ['diff', '--cached', '--binary', '--no-ext-diff', '--no-color', 'HEAD']).stdout
  const files = git(dir, ['diff', '--cached', '--numstat', '--no-renames', '-z', 'HEAD']).stdout.toString().split('\0').filter(Boolean)
    .map(row => {
      const [added, removed, path] = row.split('\t')
      return { path, added: Number(added) || 0, removed: Number(removed) || 0 }
    })
  return { patch, files }
}

// 직원에게 줄 참고 지침을 복사본 안에 놓는다. 변경분에는 들어가지 않는다.
export const REF_DIR = '.office-ref'
export function placeRefs(dir, files) {
  if (!files.length) return
  mkdirSync(join(dir, REF_DIR), { recursive: true })
  for (const path of files) copyFileSync(path, join(dir, REF_DIR, basename(path)))
  appendFileSync(join(dir, '.git', 'info', 'exclude'), `\n/${REF_DIR}/\n`)
}

// 맡긴 시점의 파일 내용. 새로 생긴 파일이면 빈 글.
export function readBefore(dir, path) {
  const out = git(dir, ['show', `HEAD:${path}`], { ok: true })
  return out.status === 0 ? out.stdout.toString() : ''
}

export function applyPatch(root, patchFile, { reverse = false } = {}) {
  requireRepo(root)
  const args = ['apply', '--binary', '--whitespace=nowarn', ...(reverse ? ['-R'] : [])]
  const check = git(root, [...args, '--check', patchFile], { ok: true })
  if (check.status !== 0) {
    const why = check.stderr.toString().trim().slice(0, 800)
    throw new Error(reverse
      ? `되돌릴 수 없습니다. 반영한 뒤에 같은 부분이 또 바뀌었습니다.\n${why}`
      : `원본이 그 사이에 바뀌어 반영할 수 없습니다. 지금 상태에서 다시 맡겨 주세요.\n${why}`)
  }
  git(root, [...args, patchFile])
}

export function readPatch(path) {
  return existsSync(path) && statSync(path).size > 0 ? readFileSync(path) : null
}

export function savePatch(path, patch) {
  writeFileSync(path, patch, { mode: 0o600 })
}
