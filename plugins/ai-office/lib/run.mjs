// AI 한 번 실행하기. 일감(runner)과 단톡방(chat)이 함께 쓴다.
import { spawn, spawnSync } from 'node:child_process'
import { createInterface } from 'node:readline'
import { clip, duration, engineLabel } from './core.mjs'
import { childEnv, command, isLoginError, resolveEngine } from './engines.mjs'
import { countCall } from './store.mjs'

const STOP = '중단 요청'

// engines에 적힌 순서대로 시도한다. 답을 준 AI와, 앞선 AI가 못 한 이유를 함께 돌려준다.
//   mode       write | read | none(도구 없이 글만)
//   onActivity 지금 하는 일을 알릴 때. (글, AI, 대타 이름)
//   onSwitch   다음 AI로 넘어갈 때. (처음 AI, 다음 AI, 이유)
export async function runWithStandIns({ engines, onSwitch, ...options }) {
  let result
  let reason = null
  for (const engine of engines) {
    if (reason) onSwitch?.(engines[0], engine, reason)
    result = await runEngine({ ...options, engine, standIn: reason ? engineLabel(options.config, engine) : null })
    if (!result.error || result.cancelled) return { ...result, engine, standInReason: reason }
    reason ??= result.error
  }
  return { ...result, engine: engines.at(-1), standInReason: engines.length > 1 ? reason : null }
}

async function runEngine({ project, config, engine, standIn, mode, model, dir, prompt, promptFile, timeoutSec = config.timeoutSec, hasChanges, isStopped, onActivity, onStart }) {
  const { adapter, settings, path } = resolveEngine(config, engine)
  if (!path) return { error: `${adapter.bin} 이(가) 설치돼 있지 않습니다. 설치: ${adapter.install}` }

  if (adapter.checkFirst) {
    const check = command(path, adapter.check)
    const out = spawnSync(check.file, check.args, { env: childEnv(config, adapter), timeout: 20_000, encoding: 'utf8', input: '', windowsHide: true, ...check.options })
    if (out.status !== 0) return { error: `로그인이 필요합니다: ${adapter.login}` }
  }
  onActivity?.(null, engine, standIn)

  const plan = adapter.build({ dir, mode, model: model ?? settings.model, prompt, promptFile })
  let run
  try {
    run = command(path, plan.args)
  } catch (error) {
    return { error: error.message }
  }
  countCall(project, engine)
  const child = spawn(run.file, run.args, {
    cwd: dir, env: childEnv(config, adapter, plan.env), detached: process.platform !== 'win32',
    stdio: [plan.stdin ? 'pipe' : 'ignore', 'pipe', 'pipe'], windowsHide: true, ...run.options,
  })
  onStart?.(child.pid)

  let final = null
  let text = ''
  let error = null
  let stderr = ''
  let last = { text: '', at: 0 }
  let stopped = null
  const stop = why => {
    stopped ??= why
    killTree(child.pid)
  }
  const timer = setTimeout(() => stop(`${duration(timeoutSec * 1000)} 안에 끝나지 않았습니다. 일을 더 작게 나눠 주세요.`), timeoutSec * 1000)
  // 진행 상황을 내보내는 CLI가 처음부터 조용하면 서버가 응답하지 않는 것으로 본다.
  const silent = adapter.read ? setTimeout(() => stop(`${duration(config.silentSec * 1000)} 동안 응답이 없습니다.`), config.silentSec * 1000) : null
  const onSignal = () => stop(STOP)
  process.once('SIGINT', onSignal)
  process.once('SIGTERM', onSignal)
  const watch = isStopped ? setInterval(() => { if (isStopped()) stop(STOP) }, 500) : null

  if (plan.stdin) {
    child.stdin.on('error', () => {})
    child.stdin.end(prompt)
  }
  child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-8000) })

  const lines = createInterface({ input: child.stdout })
  const reading = (async () => {
    for await (const line of lines) {
      clearTimeout(silent)
      let event = null
      if (adapter.read && line.trimStart().startsWith('{')) {
        try { event = JSON.parse(line) } catch { /* 일반 글로 본다 */ }
      }
      if (!event) {
        if (!adapter.read) text += `${line}\n`
        continue
      }
      const got = adapter.read(event) ?? {}
      if (got.text) text += got.text
      if (got.final) final = got.final
      if (got.error) error = got.error
      if (got.activity && got.activity !== last.text && Date.now() - last.at > 700) {
        last = { text: got.activity, at: Date.now() }
        onActivity?.(got.activity, engine, standIn)
      }
    }
  })()

  const code = await new Promise(resolve => {
    child.once('error', problem => { error = problem.message; resolve(-1) })
    child.once('close', resolve)
  })
  await reading.catch(() => {})
  clearTimeout(timer)
  clearTimeout(silent)
  clearInterval(watch)
  process.off('SIGINT', onSignal)
  process.off('SIGTERM', onSignal)

  const cancelled = stopped === STOP || Boolean(isStopped?.())
  if (stopped || cancelled) return { error: stopped ?? STOP, cancelled }
  const answer = (final ?? text).trim()
  if (code !== 0 || (error && !answer)) {
    const why = clip(error || stderr || `종료 코드 ${code}`, 400)
    return { error: isLoginError(why) ? `로그인이 필요합니다: ${adapter.login}` : why }
  }
  if (answer) return { text: answer }
  // 파일만 고치고 보고 없이 끝내는 AI가 있다. 한 일이 있으면 실패로 보지 않는다.
  if (hasChanges?.()) return { text: '(보고 없이 파일만 바꿨습니다. 변경분을 직접 확인하세요.)' }
  return { error: '답변이 비어 있습니다.' }
}

export function killTree(pid) {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true })
    return
  }
  try { process.kill(-pid, 'SIGTERM') } catch { return }
  setTimeout(() => { try { process.kill(-pid, 'SIGKILL') } catch { /* 이미 끝남 */ } }, 3000).unref()
}
