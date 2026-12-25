// Claude Code 훅: 대장과 Claude 직원이 하는 일을 사무실 기록에 남긴다.
// 사무실을 연 적 있는 프로젝트에서만 기록하고, 훅이 실패해도 Claude Code의 일은 막지 않는다.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { clip, describeTool } from '../lib/core.mjs'
import { appendEvent, currentOrder, loadConfig, officeHome, openProject, roomOfThread, rotateEvents, setStatus } from '../lib/store.mjs'

const BUILT_IN = { 'general-purpose': '지원 요원', claude: '지원 요원', Explore: '탐색 요원', Plan: '설계 요원', 'web-fetch': '웹 조사 요원' }

const input = JSON.parse(readFileSync(0, 'utf8') || '{}')

try {
  // 대타로 뜬 claude의 활동은 러너가 이미 기록한다.
  if (!process.env.AI_OFFICE_CHILD) await main(input)
} catch (error) {
  process.stderr.write(`ai-office: ${error.message}\n`)
}

async function main(e) {
  if (e.hook_event_name === 'SessionStart') installShortcut()

  const project = await openProject(e.cwd ?? process.cwd())
  if (!project.exists) return

  // 이름 없는 에이전트는 Claude Code가 추천 문구 등을 만들 때 쓰는 내부 작업이다. 직원의 말로 남기지 않는다.
  if (e.agent_id && !e.agent_type) return

  const who = employeeOf(e, project)
  switch (e.hook_event_name) {
    case 'SessionStart':
      if (e.source === 'startup') rotateEvents(project)
      appendEvent(project, { type: 'session', from: 'captain', data: { state: 'start', sessionId: e.session_id } })
      break
    case 'UserPromptSubmit':
      takeOrder(project, e.prompt ?? '')
      setStatus(project, 'captain', 'working', /^\s*</.test(e.prompt ?? '') ? '보고 확인 중' : '지시 읽는 중')
      break
    case 'PreToolUse':
      setStatus(project, who.id, e.tool_name === 'AskUserQuestion' ? 'waiting' : 'working', describeTool(e.tool_name, e.tool_input), who.extra)
      break
    case 'PostToolUse': {
      // 종료 신호 없이 끝나는 에이전트가 있어, 맡긴 쪽이 결과를 받았을 때도 자리를 비운다.
      const done = e.tool_response
      if (done?.status !== 'completed' || !done.agentId) break
      const agent = employeeOf({ agent_id: done.agentId, agent_type: done.agentType ?? e.tool_input?.subagent_type }, project)
      setStatus(project, agent.id, 'idle', '')
      break
    }
    case 'PermissionRequest':
      setStatus(project, who.id, 'waiting', '대표 승인 기다리는 중', who.extra)
      break
    case 'SubagentStart':
      setStatus(project, who.id, 'working', '일 시작', who.extra)
      break
    case 'SubagentStop':
      if (!who.isMain) {
        appendEvent(project, { type: 'message', from: who.id, to: 'captain', kind: 'report', ...currentOrder(project), text: clip(e.last_assistant_message, 200) || '일을 마쳤습니다.', data: who.extra?.data })
        setStatus(project, who.id, 'idle', '')
      }
      break
    case 'Stop':
      if (e.last_assistant_message) appendEvent(project, { type: 'message', from: 'captain', to: 'boss', kind: 'report', ...currentOrder(project), text: String(e.last_assistant_message).trim().slice(0, 3000) })
      setStatus(project, 'captain', 'idle', '')
      break
    case 'SessionEnd':
      appendEvent(project, { type: 'session', from: 'captain', data: { state: 'end', sessionId: e.session_id } })
      break
  }
}

// 대장이 어떤 지시를 처리하기 시작했는지 남긴다. 이어지는 배정과 보고가 그 지시의 방으로 간다.
function takeOrder(project, prompt) {
  if (/^\s*</.test(prompt)) return
  // 직원의 제안 앞에는 Claude Code가 안내문을 붙이므로 어디에 있든 찾는다.
  const thread = prompt.match(/\[AI 오피스 [^\]]*\][\s\S]*지시 번호: (\w+)/)?.[1]
  if (thread) {
    appendEvent(project, { type: 'order', from: 'captain', thread, room: roomOfThread(project, thread) ?? 'main' })
    return
  }
  // 패널에서 보낸 말은 앞뒤에 붙은 안내를 떼고 대표가 쓴 말만 남긴다.
  const text = prompt.replace(/^\s*\[AI 오피스 대표의 지시\]\s*/, '').replace(/\n\n\(사무실이 열려 있습니다\.[\s\S]*\)\s*$/, '').trim()
  const said = appendEvent(project, { type: 'message', from: 'boss', to: 'captain', kind: 'order', text: text.slice(0, 3000) })
  appendEvent(project, { type: 'order', from: 'captain', thread: said.id })
}

// ai-office:planner 같은 명단 속 직원이면 그 자리, 그 밖의 에이전트는 초빙 전문가로 앉힌다.
function employeeOf(e, project) {
  if (!e.agent_id) return { id: 'captain', isMain: true }
  const type = String(e.agent_type ?? '')
  const own = type.startsWith('ai-office:') ? type.slice('ai-office:'.length) : null
  if (own && loadConfig(project.root).employees.some(one => one.id === own)) return { id: own }
  const name = BUILT_IN[type] ?? type.split(':').pop()
  return { id: `guest:${e.agent_id}`, extra: { data: { name: clip(name, 16) } } }
}

// 플러그인 폴더는 업데이트마다 바뀌므로, 바뀌지 않는 자리에 실행 파일을 하나 둔다.
function installShortcut() {
  const target = pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), 'office.mjs')).href
  const text = `// AI 오피스 바로가기 (자동 생성)\nimport ${JSON.stringify(target)}\n`
  const path = join(officeHome(), 'office.mjs')
  if (existsSync(path) && readFileSync(path, 'utf8') === text) return
  mkdirSync(officeHome(), { recursive: true, mode: 0o700 })
  writeFileSync(path, text)
}
