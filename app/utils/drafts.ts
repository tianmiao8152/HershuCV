import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { randomId } from '../../shared/utils/resume'
import type { ResumeDocument } from '../../shared/schemas/resume'

/** 未登录时的本地简历。 */
export interface Draft {
  id: string
  title: string
  document: ResumeDocument
  updatedAt: number
}

/** 云端简历尚未保存成功的修改，防止刷新或断网时丢失。 */
export interface Backup {
  id: string
  userId: string
  revision: number
  title: string
  document: ResumeDocument
}

interface Schema extends DBSchema {
  drafts: { key: string, value: Draft }
  backups: { key: string, value: Backup }
  avatars: { key: string, value: Blob }
}

let opening: Promise<IDBPDatabase<Schema>> | undefined

function open() {
  opening ??= openDB<Schema>('hershucv', 1, {
    upgrade(db) {
      db.createObjectStore('drafts', { keyPath: 'id' })
      db.createObjectStore('backups', { keyPath: 'id' })
      db.createObjectStore('avatars')
    }
  }).catch((error) => {
    opening = undefined
    throw error
  })
  return opening
}

/** Vue 的响应式代理不能直接存入 IndexedDB。 */
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value))

export const isLocalId = (id: string) => id.startsWith('local_')

export class DraftConflict extends Error {
  constructor(public current: Draft) {
    super('草稿已在其他标签页修改')
  }
}

export async function listDrafts(): Promise<Draft[]> {
  return (await (await open()).getAll('drafts')).sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function getDraft(id: string) {
  return (await open()).get('drafts', id)
}

export async function createDraft(title: string, document: ResumeDocument): Promise<Draft> {
  const draft = plain({ id: randomId('local'), title, document, updatedAt: Date.now() })
  await (await open()).add('drafts', draft)
  return draft
}

/** known 是上次读到的修改时间；不一致说明其他标签页改过，不直接覆盖。 */
export async function saveDraft(id: string, title: string, document: ResumeDocument, known: number): Promise<number> {
  const value = plain({ id, title, document, updatedAt: Math.max(Date.now(), known + 1) })
  const tx = (await open()).transaction('drafts', 'readwrite')
  const current = await tx.store.get(id)
  if (current && current.updatedAt !== known) {
    await tx.done
    throw new DraftConflict(current)
  }
  await tx.store.put(value)
  await tx.done
  return value.updatedAt
}

const avatarOf = (document: ResumeDocument) =>
  document.modules.find(module => module.type === 'basic')?.items[0]?.avatarAssetId ?? null

export async function deleteDraft(id: string) {
  const db = await open()
  await db.delete('drafts', id)
  // 头像可能被复制出的草稿共用，只清理没有引用的
  const used = new Set((await db.getAll('drafts')).map(draft => avatarOf(draft.document)))
  for (const key of await db.getAllKeys('avatars')) {
    if (!used.has(key)) await db.delete('avatars', key)
  }
}

export async function saveLocalAvatar(blob: Blob): Promise<string> {
  const id = uuid()
  await (await open()).put('avatars', blob, id)
  return id
}

export async function getLocalAvatar(id: string) {
  return (await open()).get('avatars', id)
}

export async function getBackup(id: string) {
  return (await open()).get('backups', id)
}

export async function saveBackup(backup: Backup) {
  await (await open()).put('backups', plain(backup))
}

export async function deleteBackup(id: string) {
  await (await open()).delete('backups', id)
}

export async function clearBackups() {
  await (await open()).clear('backups')
}

/** crypto.randomUUID 只在 HTTPS 下可用，自部署可能使用局域网 HTTP。 */
function uuid(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = bytes[6]! & 0x0F | 0x40
  bytes[8] = bytes[8]! & 0x3F | 0x80
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
