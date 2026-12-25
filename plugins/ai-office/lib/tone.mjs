// 문장 기계 점검. AI가 썼는지 맞히거나 점수를 매기지 않는다.
// 셀 수 있는 것(되풀이되는 말투, 번역투, 고치면서 달라진 숫자)만 찾아 사람과 검수관에게 보여 준다.

// min: 이만큼 나와야 알린다. 한 번쯤은 자연스러운 표현이 많다.
const RULES = [
  { group: '비문', name: '주어와 서술어가 안 맞을 수 있음', min: 1, find: /(?:장점|단점|특징|문제|이유|원인|목적|목표|핵심)(?:은|는)\s[^.!?\n]{2,80}?[가-힣](?:합니다|해요|됩니다|돼요|있습니다|있어요|좋습니다|좋아요)(?=[.!?\n]|$)/g, unless: /(?:점|것|때문|데|거)(?:입니다|이에요|예요|에\s?있)|기 때문|라는 점|다는 점/, hint: "'~는 점입니다'처럼 짝을 맞추거나 주어를 바꾼다" },
  { group: '번역투', name: '~에 대한 ~가 이루어지다', min: 1, find: /에 대한 [가-힣]+(?:가|이) (?:이루어|진행되|실시되)/g, hint: '누가 무엇을 했는지로 푼다' },
  { group: '번역투', name: '이중 피동', min: 1, find: /(?:되어지|되어집|되어진|되어졌|보여지|보여집|보여진|보여졌|쓰여지|쓰여진|잊혀지|잊혀진|불리워)/g, hint: "'되다', '보이다'로 줄인다" },
  { group: '번역투', name: '~로 하여금', min: 1, find: /(?:으)?로 하여금/g, hint: '주어를 바꿔 푼다' },
  { group: '번역투', name: '~에 의해 ~되다', min: 1, find: /에 의해(?:서)?\s[^.!?\n]{0,20}(?:되|받|지)/g, hint: '한 사람이나 원인을 주어로 쓴다' },
  { group: '번역투', name: '~을 가지고 있다', min: 2, find: /(?:을|를) 가지고 있/g, hint: "'~이 있다'로 쓴다" },
  { group: '번역투', name: '~할 수 있게 해 주다', min: 2, find: /(?:수 있게|수 있도록) (?:해 ?(?:줍|준|줘|주)|만들어 ?(?:줍|준|줘|주)|도와)/g, hint: "'~할 수 있다'로 쓴다" },
  { group: '되풀이되는 말투', name: '없던 오해를 세우고 부정하기', min: 1, find: /단순(?:히|한)\s[^.!?\n]{1,40}?(?:아니라|넘어|그치지)/g, hint: '실제로 바로잡는 말이 아니면 뒤의 내용만 남긴다' },
  { group: '되풀이되는 말투', name: '접착제 같은 이음말', min: 2, find: /(?:이를|그를|이것을) (?:통해|바탕으로|기반으로|위해)|(?:나아가|궁극적으로|더불어|아울러|뿐만 아니라)/g, hint: '앞뒤 문장을 이어 붙인다' },
  { group: '되풀이되는 말투', name: '추상적인 말', min: 1, find: /(?:효율성|경쟁력|편의성|생산성|전문성)(?:을|를)?\s?(?:제고|강화|극대화|향상|확보)|시너지|패러다임|혁신적|차별화된/g, hint: '실제로 한 일로 바꾼다. 자료에 없으면 지어내지 말고 묻는다' },
  { group: '되풀이되는 말투', name: '어디에나 붙는 도입', min: 1, find: /(?:요즘|최근|현대 사회|오늘날|바쁜 일상)[^.!?\n]{0,40}(?:관심|주목|화두|각광|시대|필수)|(?:알아보겠습니다|알아볼게요|알아보도록|살펴보겠습니다|살펴볼게요|소개해 ?드리겠습니다|소개해 ?드릴게요)/g, hint: '장면, 사실, 답으로 시작한다' },
  { group: '되풀이되는 말투', name: '어디에나 붙는 맺음', min: 1, find: /(?:결국|결론적으로)[^.!?\n]{0,30}(?:중요|핵심|달려)|도움이 (?:되|됐)[^.!?\n]*(?:바랍니다|바라요|좋겠습니다|좋겠어요)|(?:여러분도|지금 바로|오늘부터)[^.!?\n]*(?:보세요|시작하세요)/g, hint: '할 말이 끝났으면 거기서 멈춘다' },
  { group: '되풀이되는 말투', name: '~라면 ~해 보세요', min: 2, find: /(?:라면|다면|싶다면)[^.!?\n]{0,60}(?:보세요|추천해요|추천합니다|추천드려요)/g, hint: '한 번만 쓰거나 바로 할 일을 적는다' },
  { group: '꾸밈', name: '질문형 소제목', min: 3, find: /^#{1,6} .*\?\s*$/gm, hint: '내용을 말하는 제목으로 바꾼다' },
  { group: '꾸밈', name: '굵은 글씨', min: 6, find: /\*\*[^*\n]+\*\*/g, hint: '꼭 봐야 할 곳에만 남긴다' },
  { group: '꾸밈', name: '이모지', min: 4, find: /\p{Extended_Pictographic}/gu, hint: '줄인다' },
  { group: '꾸밈', name: '줄표', min: 2, find: /\s?—\s?/g, hint: '마침표나 쉼표로 바꾼다' },
  { group: '꾸밈', name: '이음말 뒤 쉼표', min: 5, find: /[가-힣](?:고|며|면|서|지만|는데),\s/g, hint: '읽을 때 쉬지 않는 자리의 쉼표를 지운다' },
]
const SAME_THING = [['이용자', '사용자', '유저', '고객'], ['구독자', '팔로워', '독자']]

export function checkTone(raw) {
  const text = visibleText(raw)
  const found = []
  for (const rule of RULES) {
    const hits = [...text.matchAll(rule.find)].filter(hit => !rule.unless?.test(hit[0]))
    if (hits.length < rule.min) continue
    found.push({ group: rule.group, name: rule.name, hint: rule.hint, count: hits.length, spots: hits.slice(0, 5).map(hit => ({ line: lineAt(text, hit.index), quote: hit[0].replace(/\s+/g, ' ').trim().slice(0, 60) })) })
  }
  for (const words of SAME_THING) {
    const used = words.filter(word => text.includes(word))
    if (used.length > 1) found.push({ group: '낱말', name: '같은 대상을 다르게 부를 수 있음', hint: '같은 뜻이면 처음 쓴 말로 맞춘다', count: used.length, spots: used.map(word => ({ line: lineAt(text, text.indexOf(word)), quote: word })) })
  }
  return found
}

// 앞부분 정보, 코드, 인용, 주소는 빼고 본다. 줄 번호가 바뀌지 않게 빈칸으로 바꾼다.
function visibleText(raw) {
  const blank = part => part.replace(/[^\n]/g, ' ')
  return String(raw).normalize('NFC')
    .replace(/^---\n[\s\S]*?\n---(?=\n|$)/, blank)
    .replace(/```[\s\S]*?```/g, blank)
    .replace(/`[^`\n]+`/g, blank)
    .replace(/^>.*$/gm, blank)
    .replace(/https?:\/\/\S+/g, blank)
}
const lineAt = (text, index) => text.slice(0, index).split('\n').length

const NUMBER = /\d[\d,]*(?:\.\d+)?\s?(?:%|퍼센트|원|천원|만원|만 원|백만원|억원|억 원|달러|명|건|개|곳|회|번|배|위|일|월|년|주|시간|분|초|시|kg|g|km|m|cm|MB|GB)?/g
const CERTAINTY = ['예정', '계획', '검토', '추정', '가능', '필요', '확인하지 못', '아직', '약 ', '이상', '이하', '미만', '초과']

// 고치기 전과 뒤에서 달라진 숫자, 인용, 주소, 단정의 세기를 찾는다.
export function compareFacts(before, after) {
  const pull = (text, pattern) => (String(text).normalize('NFC').match(pattern) ?? []).map(one => one.replace(/\s+/g, ' ').trim())
  const pairs = [
    ['숫자', pull(before, NUMBER), pull(after, NUMBER)],
    ['인용', pull(before, /["“‘'][^"”’'\n]{2,80}["”’']/g), pull(after, /["“‘'][^"”’'\n]{2,80}["”’']/g)],
    ['주소', pull(before, /https?:\/\/[^\s)\]]+/g), pull(after, /https?:\/\/[^\s)\]]+/g)],
  ]
  const out = pairs.map(([name, old, now]) => ({ name, removed: minus(old, now), added: minus(now, old) }))
  const count = (text, word) => String(text).normalize('NFC').split(word).length - 1
  out.push({ name: '단정의 세기', removed: CERTAINTY.filter(word => count(before, word) > count(after, word)).map(word => word.trim()), added: [] })
  return out.filter(one => one.removed.length || one.added.length)
}

function minus(list, other) {
  const left = [...other]
  return list.filter(one => {
    const at = left.indexOf(one)
    if (at < 0) return true
    left.splice(at, 1)
    return false
  })
}

export function describeTone(found, changed) {
  const lines = found.map(one => `- [${one.group}] ${one.name} ${one.count}번: ${one.spots.map(spot => `${spot.line}번째 줄 "${spot.quote}"`).join(', ')} → ${one.hint}`)
  for (const one of changed ?? []) {
    if (one.removed.length) lines.push(`- [뜻 확인] 고친 뒤 사라진 ${one.name}: ${one.removed.slice(0, 12).join(', ')}`)
    if (one.added.length) lines.push(`- [뜻 확인] 고친 뒤 생긴 ${one.name}: ${one.added.slice(0, 12).join(', ')}`)
  }
  return lines.length ? lines.join('\n') : '- 걸린 것 없음'
}
