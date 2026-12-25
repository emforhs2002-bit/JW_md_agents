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

  // 단톡방. 직원끼리 끝없이 떠들지 않게 하는 한도다.
  chat: {
    maxReplies: 6,      // 말 한마디에서 시작된 직원 답장의 최대 수
    dailyLimit: 60,     // AI마다 하루에 단톡방에서 부를 수 있는 횟수
    timeoutSec: 180,
    routerModel: 'haiku', // 누가 답할지 고르는 데만 쓰는 가벼운 모델
  },

  departments: [
    { id: 'front', name: '대표석' },
    { id: 'plan', name: '기획 테이블', goal: '계획과 자료 조사' },
    { id: 'mkt', name: '마케팅실', goal: '블로그, 인스타그램, 페이스북 콘텐츠' },
    { id: 'study', name: '자료실', goal: '수익화 공부와 지식 정리' },
    { id: 'dev', name: '개발실', goal: '프로그램과 화면 만들기' },
    { id: 'check', name: '검사실', goal: '검토와 확인' },
  ],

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
      persona: 'researcher', refs: ['marketingskills/customer-research.md'], reviewAs: 'editor', strength: '긴 문서와 넓은 코드 훑기, 자료 조사',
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
      persona: 'blog', refs: ['marketingskills/copywriting.md', 'marketingskills/content-strategy.md'], reviewAs: 'editor', strength: '블로그 글, 제목과 검색어, 긴 글 다듬기',
    },
    {
      id: 'sns', name: 'SNS 담당', engine: 'muse', kind: 'external', room: 'mkt', mode: 'write',
      persona: 'sns', refs: ['marketingskills/social.md', 'marketingskills/carousel-frameworks.md', 'marketingskills/short-form-video.md', 'marketingskills/platform-limits.md'], reviewAs: 'editor', strength: '인스타 카드와 릴스 대본, 페이스북 글, 그림 지시문',
    },
    {
      id: 'money', name: '수익화 연구원', engine: 'gemini', kind: 'external', room: 'study', mode: 'read',
      persona: 'money', refs: ['marketingskills/offers.md'], reviewAs: 'editor', strength: '수익화 방법 조사, 비용과 조건 따지기, 지식 노트',
    },
    {
      id: 'reviewer', name: '검토 담당', engine: 'cross', kind: 'external', room: 'check', mode: 'read',
      persona: 'reviewer', reviews: true, strength: '코드, 글, 조사 결과를 작성자와 다른 AI로 교차 검토',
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

// 추가한 부서(department.json)를 설정 한 겹으로 바꾼다. 부서 하나가 사무실의 방 하나, 단톡방 하나가 된다.
export function departmentLayer(dept, folder) {
  return {
    departments: [{ id: dept.id, name: dept.name, goal: dept.goal ?? '', isCustom: true }],
    employees: dept.employees.map(({ guide, ...one }) => ({
      ...one, room: dept.id, kind: 'external', ...(guide ? { guidePath: `${folder}/${guide}` } : {}),
      ...(one.gate ? { reviews: true } : {}),
    })),
  }
}

// 단톡방 목록: 전체방, 부서방, 직원과의 1:1 방.
export function chatRooms(config) {
  const everyone = config.employees.map(one => one.id)
  return [
    { id: 'main', name: '전체방', members: everyone },
    ...config.departments.map(dept => ({ id: `dept:${dept.id}`, name: dept.name, goal: dept.goal, members: config.employees.filter(one => one.room === dept.id && one.kind !== 'captain').map(one => one.id) })).filter(room => room.members.length),
    ...config.employees.map(one => ({ id: `dm:${one.id}`, name: one.name, members: [one.id], isDirect: true })),
  ]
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
    Object.assign(out.chat, layer.chat)
    for (const dept of layer.departments ?? []) {
      const at = out.departments.findIndex(one => one.id === dept.id)
      if (at >= 0) out.departments[at] = { ...out.departments[at], ...dept }
      else out.departments.push(dept)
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
