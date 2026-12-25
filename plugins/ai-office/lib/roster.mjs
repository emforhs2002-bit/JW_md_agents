// 직원 명단과 AI 연결 설정의 기본값.
// 사용자는 이 파일을 고치지 않고 ~/.ai-office/config.json 이나
// 프로젝트의 .ai-office.json 으로 덮어쓴다. (docs/DESIGN.md 5장)
// Node와 Claude Code 패널이 함께 읽으므로 외부 모듈을 쓰지 않는다.

export const DEFAULT_CONFIG = {
  // subscription: API 키 환경변수를 빼고 실행해 구독 로그인만 쓴다.
  // any: 환경변수의 API 키도 그대로 넘긴다.
  billing: 'subscription',
  timeoutSec: 540,
  // 이 시간 동안 첫 응답이 없으면 멈추고 대타에게 넘긴다.
  silentSec: 120,
  // 로그인이 안 됐거나 실행에 실패한 AI의 일을 대신할 연결. null이면 대신하지 않는다.
  fallback: 'claude',

  engines: {
    claude: { label: 'Claude', model: null, dataUse: 'private' },
    gpt: { label: 'GPT', model: null, dataUse: 'private' },
    muse: { label: 'Muse', model: null, dataUse: 'private' },
    gemini: { label: 'Gemini', model: null, dataUse: 'private' },
    // Big Pickle은 무료 기간에 입력 데이터가 모델 개선에 쓰일 수 있다고 안내돼 있어
    // 'training'으로 둔다. 이 값이면 지정한 파일만 넘긴다.
    pickle: { label: '피클', model: 'opencode/big-pickle', dataUse: 'training' },
  },

  employees: [
    {
      id: 'captain', name: '대장', engine: 'claude', kind: 'captain', room: 'front', mode: 'write',
      strength: '지시 해석, 일 나누기, 결과 합치기',
    },
    {
      id: 'planner', name: '플래너', engine: 'claude', kind: 'subagent', room: 'plan', mode: 'read',
      strength: '요구사항 정리, 작업 쪼개기, 완료 조건 정하기',
    },
    {
      id: 'researcher', name: '리서처', engine: 'gemini', kind: 'external', room: 'plan', mode: 'read',
      persona: 'researcher', reviewAs: 'editor', strength: '긴 문서와 넓은 코드 훑기, 자료 조사',
    },
    {
      id: 'gpt-dev', name: '메인 개발자', engine: 'gpt', kind: 'external', room: 'dev', mode: 'write',
      persona: 'gpt-dev', strength: '여러 파일에 걸친 구현, 서버와 데이터, 까다로운 버그',
    },
    {
      id: 'muse-dev', name: '화면 개발자', engine: 'muse', kind: 'external', room: 'dev', mode: 'write',
      persona: 'muse-dev', strength: '화면과 디자인 구현, 빠른 시안',
    },
    {
      id: 'pickle-dev', name: '보조 개발자', engine: 'pickle', kind: 'external', room: 'dev', mode: 'write',
      persona: 'pickle-dev', strength: '범위가 좁은 수정, 반복 작업, 문서와 테스트 초안',
    },
    {
      id: 'blog', name: '블로그 작가', engine: 'gpt', kind: 'external', room: 'mkt', mode: 'write',
      persona: 'blog', reviewAs: 'editor', strength: '블로그 글, 제목과 검색어, 긴 글 다듬기',
    },
    {
      id: 'sns', name: 'SNS 담당', engine: 'muse', kind: 'external', room: 'mkt', mode: 'write',
      persona: 'sns', reviewAs: 'editor', strength: '인스타 카드와 릴스 대본, 페이스북 글, 그림 지시문',
    },
    {
      id: 'money', name: '수익화 연구원', engine: 'gemini', kind: 'external', room: 'study', mode: 'read',
      persona: 'money', reviewAs: 'editor', strength: '수익화 방법 조사, 비용과 조건 따지기, 지식 노트',
    },
    {
      id: 'reviewer', name: '검토 담당', engine: 'cross', kind: 'external', room: 'check', mode: 'read',
      persona: 'reviewer', strength: '코드, 글, 조사 결과를 작성자와 다른 AI로 교차 검토',
    },
    {
      id: 'qa', name: 'QA', engine: 'claude', kind: 'subagent', room: 'check', mode: 'read',
      strength: '실행과 테스트로 완료 조건 확인',
    },
    {
      id: 'security', name: '보안 검사관', engine: 'claude', kind: 'subagent', room: 'check', mode: 'read',
      strength: '비밀값 노출, 권한, 입력 검증 점검',
    },
  ],

  // 검토 담당이 쓸 AI의 우선순위. 작성자와 같은 AI는 건너뛴다.
  reviewOrder: ['gpt', 'gemini', 'muse', 'claude'],
}

export const ROOMS = {
  front: '대표석',
  plan: '기획 테이블',
  mkt: '마케팅실',
  study: '자료실',
  dev: '개발실',
  check: '검사실',
  lounge: '휴게실',
}

// 뒤에 온 설정이 이긴다. 직원은 id가 같으면 덮어쓰고, 새 id면 추가한다.
export function mergeConfig(...layers) {
  const out = structuredCloneSafe(DEFAULT_CONFIG)
  for (const layer of layers) {
    if (!layer || typeof layer !== 'object') continue
    for (const key of ['billing', 'timeoutSec', 'silentSec', 'fallback', 'reviewOrder']) {
      if (layer[key] !== undefined) out[key] = layer[key]
    }
    for (const [id, engine] of Object.entries(layer.engines ?? {})) {
      out.engines[id] = { label: id, model: null, dataUse: 'private', ...out.engines[id], ...engine }
    }
    for (const person of layer.employees ?? []) {
      if (!person?.id) continue
      const at = out.employees.findIndex(one => one.id === person.id)
      if (at >= 0) out.employees[at] = { ...out.employees[at], ...person }
      else out.employees.push({ name: person.id, engine: 'claude', kind: 'external', room: 'dev', mode: 'read', strength: '', ...person })
    }
  }
  out.employees = out.employees.filter(one => !one.disabled)
  return out
}

function structuredCloneSafe(value) {
  return JSON.parse(JSON.stringify(value))
}
