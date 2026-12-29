import { z } from 'zod'
import { resumeDocumentSchema, resumeTitleSchema, type ResumeDocument } from '../../shared/schemas/resume'
import { createDraft, getBackup, getDraft, getLocalAvatar, isLocalId, saveLocalAvatar } from './drafts'

/** 简历的读取、新建与 JSON 导入导出；本地草稿和云端简历使用同一组函数。 */

export interface LoadedResume {
  title: string
  document: ResumeDocument
}

export interface CloudResume extends LoadedResume {
  id: string
  revision: number
  updatedAt: string
}

const FALLBACK_TITLE = '未命名简历'
export const safeTitle = (title: string) => title.trim().slice(0, 100) || FALLBACK_TITLE

export function basicInfoOf(document: ResumeDocument) {
  const module = document.modules.find(item => item.type === 'basic')
  return module?.type === 'basic' ? module.items[0] : undefined
}

function withAvatar(document: ResumeDocument, avatarAssetId: string | null): ResumeDocument {
  const copy: ResumeDocument = JSON.parse(JSON.stringify(document))
  const info = basicInfoOf(copy)
  if (info) info.avatarAssetId = avatarAssetId
  return copy
}

/** 打印和导出时读取：有未保存的修改则优先使用。 */
export async function loadResume(id: string, userId?: string): Promise<LoadedResume> {
  if (isLocalId(id)) {
    const draft = await getDraft(id)
    if (!draft) throw new Error('这份草稿不存在，可能保存在其他浏览器中')
    return draft
  }
  const { resume } = await $fetch<{ resume: CloudResume }>(`/api/resumes/${id}`)
  const backup = await getBackup(id).catch(() => undefined)
  return backup && backup.userId === userId && backup.revision === resume.revision ? backup : resume
}

export async function loadAvatar(id: string, assetId: string): Promise<Blob | undefined> {
  return isLocalId(id) ? getLocalAvatar(assetId) : $fetch<Blob>(`/api/assets/${assetId}`, { responseType: 'blob' })
}

const readDataUrl = (blob: Blob) => new Promise<string>((done, reject) => {
  const reader = new FileReader()
  reader.onload = () => done(reader.result as string)
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(blob)
})

export async function uploadAvatar(blob: Blob): Promise<string> {
  const data = (await readDataUrl(blob)).split(',')[1]
  const { asset } = await $fetch<{ asset: { id: string } }>('/api/assets', { method: 'POST', body: { data } })
  return asset.id
}

/** 新建简历并返回 ID。cloud 为 false 时保存在本机。 */
export async function createResume(cloud: boolean, title: string, document: ResumeDocument, avatar?: Blob): Promise<string> {
  const avatarId = avatar ? await (cloud ? uploadAvatar(avatar) : saveLocalAvatar(avatar)) : null
  const prepared = withAvatar(document, avatarId)
  if (!cloud) return (await createDraft(safeTitle(title), prepared)).id
  const checked = resumeDocumentSchema.safeParse(prepared)
  if (!checked.success) throw new Error(`“${safeTitle(title)}”中有内容格式不正确，请先在编辑器中修改`)
  const { resume } = await $fetch<{ resume: { id: string } }>('/api/resumes', {
    method: 'POST',
    body: { title: safeTitle(title), document: checked.data }
  })
  return resume.id
}

/** 复制到指定位置，头像一并复制。 */
export async function duplicateResume(id: string, cloud: boolean, title: string, source: LoadedResume): Promise<string> {
  const assetId = basicInfoOf(source.document)?.avatarAssetId
  return createResume(cloud, title, source.document, assetId ? await loadAvatar(id, assetId) : undefined)
}

const MAX_IMPORT_BYTES = 5 * 1024 * 1024

const exportSchema = z.object({
  format: z.literal('hershucv'),
  version: z.literal(1),
  title: resumeTitleSchema,
  document: resumeDocumentSchema,
  avatar: z.string().regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/).optional()
})

export async function exportJson(id: string, source: LoadedResume) {
  const assetId = basicInfoOf(source.document)?.avatarAssetId
  const blob = assetId ? await loadAvatar(id, assetId).catch(() => undefined) : undefined
  const avatar = blob && await readDataUrl(blob)
  const content = { format: 'hershucv', version: 1, title: safeTitle(source.title), document: withAvatar(source.document, null), avatar }
  downloadBlob(new Blob([JSON.stringify(content, null, 2)], { type: 'application/json' }), `${safeTitle(source.title)}.json`)
}

export async function importJson(file: File, cloud: boolean): Promise<string> {
  if (file.size > MAX_IMPORT_BYTES) throw new Error('文件不能超过 5MB')
  let raw: unknown
  try {
    raw = JSON.parse(await file.text())
  } catch {
    throw new Error('文件不是合法的 JSON')
  }
  const parsed = exportSchema.safeParse(raw)
  if (!parsed.success) throw new Error('文件不是 HershuCV 导出的简历，或内容已损坏')
  const { title, document, avatar } = parsed.data
  return createResume(cloud, title, document, avatar ? await (await fetch(avatar)).blob() : undefined)
}

export function downloadBlob(blob: Blob, name: string) {
  const link = window.document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name.replace(/[\\/:*?"<>|]/g, '_')
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}

/** 从接口错误中取出给用户看的说明。 */
export function errorText(error: unknown, fallback = '操作失败，请稍后再试'): string {
  const { data, message, statusCode } = error as { data?: { message?: string }, message?: string, statusCode?: number }
  if (data?.message) return data.message
  if (error && typeof error === 'object' && 'request' in error) return statusCode ? fallback : '网络连接失败，请检查网络'
  return message || fallback
}
