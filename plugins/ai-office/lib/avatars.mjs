// 직원 그림. ~/.ai-office/avatars/<직원>[-자세].<확장자> 하나가 그림 하나다.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { officeHome } from './store.mjs'

export const POSES = ['base', 'working', 'idle']
const MAX_BYTES = 8 * 1024 * 1024
const TYPES = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }
const dir = () => join(officeHome(), 'avatars')

// 확장자가 아니라 내용으로 형식을 정한다.
function kindOf(data) {
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png'
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'jpg'
  if (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') return 'webp'
  return null
}

export function setAvatar(id, path, pose = 'base') {
  if (!POSES.includes(pose)) throw new Error(`자세는 ${POSES.join(', ')} 중 하나입니다.`)
  if (!existsSync(path)) throw new Error(`그림 파일이 없습니다: ${path}`)
  if (statSync(path).size > MAX_BYTES) throw new Error('그림이 8MB보다 큽니다. 줄여서 넣어 주세요.')
  const data = readFileSync(path)
  const kind = kindOf(data)
  if (!kind) throw new Error('PNG, JPG, WebP 그림만 넣을 수 있습니다.')
  removeAvatar(id, pose)
  mkdirSync(dir(), { recursive: true, mode: 0o700 })
  writeFileSync(join(dir(), `${stem(id, pose)}.${kind}`), data)
}

export function removeAvatar(id, pose) {
  for (const one of listFiles()) if (one.id === id && (!pose || one.pose === pose)) rmSync(join(dir(), one.file))
}

// { blog: { base: '버전', working: '버전' } }. 버전이 바뀌면 화면이 다시 받는다.
export function listAvatars() {
  const out = {}
  for (const one of listFiles()) (out[one.id] ??= {})[one.pose] = String(Math.round(statSync(join(dir(), one.file)).mtimeMs))
  return out
}

export function readAvatar(id, pose) {
  const found = listFiles().find(one => one.id === id && one.pose === pose)
  return found ? { type: TYPES[found.kind], data: readFileSync(join(dir(), found.file)) } : null
}

const stem = (id, pose) => (pose === 'base' ? id : `${id}--${pose}`)

function listFiles() {
  if (!existsSync(dir())) return []
  return readdirSync(dir()).flatMap(file => {
    const found = file.match(/^([\w-]+?)(?:--(working|idle))?\.(png|jpg|webp)$/)
    return found ? [{ file, id: found[1], pose: found[2] ?? 'base', kind: found[3] }] : []
  })
}
