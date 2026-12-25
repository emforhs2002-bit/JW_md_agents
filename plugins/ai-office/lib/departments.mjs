// 부서 추가. 부서는 폴더 하나다: department.json 과 직원마다 지침 MD 하나.
//   준비된 부서   플러그인의 departments/<부서>
//   추가한 부서   ~/.ai-office/departments/<부서>
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULT_CONFIG } from './roster.mjs'
import { isRef } from './runner.mjs'
import { departmentsHome, loadConfig, readJson, writeJson } from './store.mjs'

const CATALOG = join(dirname(dirname(fileURLToPath(import.meta.url))), 'departments')
const ID = /^[a-z][a-z0-9-]{1,30}$/
const MAX_GUIDE = 20_000

export function listCatalog() {
  if (!existsSync(CATALOG)) return []
  return readdirSync(CATALOG).sort().map(id => readJson(join(CATALOG, id, 'department.json'))).filter(Boolean)
    .map(dept => ({ ...summary(dept), isAdded: existsSync(join(departmentsHome(), dept.id)) }))
}

export function listAdded() {
  if (!existsSync(departmentsHome())) return []
  return readdirSync(departmentsHome()).filter(id => ID.test(id)).sort().map(id => readJson(join(departmentsHome(), id, 'department.json'))).filter(Boolean).map(summary)
}

const summary = dept => ({ id: dept.id, name: dept.name, goal: dept.goal ?? '', employees: dept.employees.map(({ id, name, engine, strength, gate }) => ({ id, name, engine, strength, gate: gate ?? null })) })

// 준비된 부서 이름이나 부서 폴더를 받아 추가한다. 문제가 있으면 아무것도 바꾸지 않는다.
export function addDepartment(source) {
  const folder = ID.test(source) && existsSync(join(CATALOG, source)) ? join(CATALOG, source) : resolve(source)
  const dept = readJson(join(folder, 'department.json'))
  if (!dept) throw new Error(`부서를 찾지 못했습니다: ${source}\n준비된 부서: ${listCatalog().map(one => one.id).join(', ') || '없음'}`)
  return install(dept, name => {
    const path = join(folder, name)
    if (!existsSync(path) || !statSync(path).isFile()) throw new Error(`지침 파일이 없습니다: ${name}`)
    return readFileSync(path, 'utf8')
  })
}

// 화면에서 적은 내용으로 새 부서를 만든다.
export function createDepartment({ name, goal, employees }) {
  const id = freeId('team', one => existsSync(join(departmentsHome(), one)))
  const guides = {}
  const dept = {
    id, name: String(name ?? '').trim(), goal: String(goal ?? '').trim(),
    employees: (Array.isArray(employees) ? employees : []).map((one, index) => {
      const file = `${id}-${index + 1}.md`
      guides[file] = `${String(one.guide ?? '').trim() || `- ${String(one.strength ?? '').trim()}`}\n`
      return { id: `${id}-${index + 1}`, name: String(one.name ?? '').trim(), engine: one.engine, mode: one.mode, strength: String(one.strength ?? '').trim(), guide: file }
    }),
  }
  return install(dept, file => guides[file])
}

export function removeDepartment(id) {
  if (!ID.test(id) || !existsSync(join(departmentsHome(), id))) throw new Error(`추가한 부서가 아닙니다: ${id}`)
  const dept = readJson(join(departmentsHome(), id, 'department.json'))
  rmSync(join(departmentsHome(), id), { recursive: true })
  return summary(dept)
}

function install(dept, readGuide) {
  check(dept)
  const guides = dept.employees.filter(one => one.guide).map(one => [one.guide, readGuide(one.guide)])
  for (const [file, text] of guides) if (text.length > MAX_GUIDE) throw new Error(`지침이 너무 깁니다(${MAX_GUIDE}자까지): ${file}`)
  mkdirSync(departmentsHome(), { recursive: true, mode: 0o700 })
  const target = join(departmentsHome(), dept.id)
  if (existsSync(target)) throw new Error(`이미 있는 부서입니다: ${dept.name}`)
  // 다 쓴 뒤에 한 번에 옮긴다. 반쯤 만들어진 부서가 보이지 않게.
  const temp = mkdtempSync(join(departmentsHome(), '.new-'))
  for (const [file, text] of guides) writeFileSync(join(temp, file), text)
  writeJson(join(temp, 'department.json'), dept)
  renameSync(temp, target)
  return summary(dept)
}

function check(dept) {
  const fail = why => { throw new Error(`부서를 추가할 수 없습니다: ${why}`) }
  if (!ID.test(dept.id ?? '')) fail('id는 영어 소문자, 숫자, -로 2~31자여야 합니다.')
  if (!isLabel(dept.name)) fail('부서 이름은 1~14자로 적어 주세요.')
  if (String(dept.goal ?? '').length > 200) fail('하는 일은 200자까지 적을 수 있습니다.')
  if (!Array.isArray(dept.employees) || dept.employees.length < 1 || dept.employees.length > 4) fail('직원은 1~4명이어야 합니다.')
  const config = loadConfig(null)
  if (config.departments.some(one => one.id === dept.id)) fail(`이미 있는 부서 번호입니다: ${dept.id}`)
  if (config.departments.some(one => one.name === dept.name)) fail(`이미 있는 부서 이름입니다: ${dept.name}`)
  const ids = new Set(config.employees.map(one => one.id))
  const names = new Set(['대표', ...config.employees.map(one => one.name)])
  for (const one of dept.employees) {
    if (!ID.test(one.id ?? '') || ids.has(one.id)) fail(`직원 번호가 올바르지 않거나 이미 있습니다: ${one.id}`)
    if (!isLabel(one.name) || names.has(one.name)) fail(`직원 이름은 1~14자이고 다른 직원과 달라야 합니다: ${one.name}`)
    if (one.engine !== 'cross' && !DEFAULT_CONFIG.engines[one.engine] && !config.engines[one.engine]) fail(`없는 AI입니다: ${one.engine}`)
    if (!['read', 'write'].includes(one.mode)) fail(`${one.name}의 mode는 read 또는 write여야 합니다.`)
    if (!one.strength || one.strength.length > 200) fail(`${one.name}이(가) 할 일을 200자 안에서 적어 주세요.`)
    if (one.guide && !/^[\w-]{1,60}\.md$/.test(one.guide)) fail(`지침 파일 이름이 올바르지 않습니다: ${one.guide}`)
    if (one.refs && !(Array.isArray(one.refs) && one.refs.every(isRef))) fail(`${one.name}의 refs에는 vendor 폴더의 파일만 적을 수 있습니다.`)
    if (one.gate !== undefined && (!Array.isArray(one.gate) || !one.gate.length || one.gate.some(path => typeof path !== 'string' || !path || path.startsWith('/') || path.includes('..')))) fail(`${one.name}의 gate에는 프로젝트 안의 폴더를 적어 주세요.`)
    if (one.gate && one.mode !== 'read') fail('검수 직원은 파일을 고치지 않으므로 mode가 read여야 합니다.')
    ids.add(one.id)
    names.add(one.name)
  }
}

const isLabel = value => typeof value === 'string' && value.trim() === value && value.length >= 1 && value.length <= 14 && !/[\n@<>\[\]]/.test(value)

function freeId(base, isTaken) {
  let n = 1
  while (isTaken(`${base}${n}`)) n += 1
  return `${base}${n}`
}
