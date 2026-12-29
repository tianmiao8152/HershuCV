import { randomBytes } from 'node:crypto'
import { and, desc, eq, sql } from 'drizzle-orm'
import type { Database } from './database/client'
import { asset, resume, resumeShare, template } from './database/schema'
import {
  createEmptyDocument,
  hideDocumentContact,
  keepDocumentLocales,
  keepVisibleContent
} from '../shared/utils/resume'
import type {
  ResumeDocument,
  UpdateResumeInput,
  UpdateShareInput
} from '../shared/schemas/resume'

export const DEFAULT_TITLE = '未命名简历'
const MAX_TITLE = 100
const TITLE_COPY_SUFFIX = ' 副本'
/** 技术性容量上限，防止滥用，不是付费额度。 */
export const MAX_RESUMES = 200

function clipTitle(title: string) {
  const trimmed = title.trim()
  return trimmed.length > MAX_TITLE ? trimmed.slice(0, MAX_TITLE) : trimmed || DEFAULT_TITLE
}

export type ResumeRow = typeof resume.$inferSelect
export type ShareRow = typeof resumeShare.$inferSelect

export async function listResumes(database: Database, userId: string) {
  const rows = await database.orm
    .select({
      id: resume.id,
      title: resume.title,
      revision: resume.revision,
      template: sql<string>`${resume.document}->>'template'`,
      createdAt: resume.createdAt,
      updatedAt: resume.updatedAt,
      shareToken: resumeShare.token,
      shareEnabled: resumeShare.enabled
    })
    .from(resume)
    .leftJoin(resumeShare, eq(resumeShare.resumeId, resume.id))
    .where(eq(resume.userId, userId))
    .orderBy(desc(resume.updatedAt))
  return rows
}

export class NotFoundError extends Error {
  override name = 'NotFoundError'
}

export class LimitError extends Error {
  override name = 'LimitError'
}

export class ConflictError extends Error {
  override name = 'ConflictError'
  constructor(public current: ResumeRow) {
    super('版本冲突')
  }
}

export async function createResumeFor(
  database: Database,
  userId: string,
  input: { title?: string, document?: ResumeDocument, templateId?: string, copyResumeId?: string }
): Promise<ResumeRow> {
  if (await database.orm.$count(resume, eq(resume.userId, userId)) >= MAX_RESUMES) {
    throw new LimitError(`最多保存 ${MAX_RESUMES} 份简历，请先删除不需要的简历`)
  }
  let title = input.title ?? DEFAULT_TITLE
  let document = input.document

  if (input.templateId) {
    const [row] = await database.orm
      .select()
      .from(template)
      .where(and(eq(template.id, input.templateId), eq(template.published, true)))
    if (!row) throw new NotFoundError('模板不存在')
    document ??= row.document
    title = input.title ?? row.title
  }

  if (input.copyResumeId) {
    const [row] = await database.orm
      .select()
      .from(resume)
      .where(and(eq(resume.id, input.copyResumeId), eq(resume.userId, userId)))
    if (!row) throw new NotFoundError('简历不存在')
    document ??= row.document
    title = input.title ?? `${row.title}${TITLE_COPY_SUFFIX}`
  }

  document ??= createEmptyDocument()
  const [created] = await database.orm
    .insert(resume)
    .values({ userId, title: clipTitle(title), document })
    .returning()
  return created!
}

export async function getOwnedResume(database: Database, userId: string, id: string): Promise<ResumeRow> {
  const [row] = await database.orm
    .select()
    .from(resume)
    .where(and(eq(resume.id, id), eq(resume.userId, userId)))
  if (!row) throw new NotFoundError('简历不存在')
  return row
}

export async function updateOwnedResume(
  database: Database,
  userId: string,
  id: string,
  input: UpdateResumeInput
): Promise<ResumeRow> {
  const existing = await getOwnedResume(database, userId, id)
  if (existing.revision !== input.revision) throw new ConflictError(existing)
  const [updated] = await database.orm
    .update(resume)
    .set({
      ...(input.title !== undefined && { title: input.title }),
      ...(input.document !== undefined && { document: input.document }),
      revision: existing.revision + 1,
      updatedAt: new Date()
    })
    .where(and(eq(resume.id, id), eq(resume.userId, userId), eq(resume.revision, input.revision)))
    .returning()
  if (!updated) {
    const current = await getOwnedResume(database, userId, id)
    throw new ConflictError(current)
  }
  return updated
}

export async function deleteOwnedResume(database: Database, userId: string, id: string) {
  const deleted = await database.orm
    .delete(resume)
    .where(and(eq(resume.id, id), eq(resume.userId, userId)))
    .returning({ id: resume.id })
  if (!deleted.length) throw new NotFoundError('简历不存在')
}

export async function upsertShare(
  database: Database,
  userId: string,
  resumeId: string,
  input: UpdateShareInput
): Promise<ShareRow> {
  await getOwnedResume(database, userId, resumeId)
  const [existing] = await database.orm
    .select()
    .from(resumeShare)
    .where(eq(resumeShare.resumeId, resumeId))
  const expiresAt = input.expiresAt === undefined ? existing?.expiresAt ?? null : input.expiresAt ? new Date(input.expiresAt) : null

  if (existing) {
    const [updated] = await database.orm
      .update(resumeShare)
      .set({
        locale: input.locale,
        hideContact: input.hideContact,
        enabled: input.enabled,
        expiresAt,
        updatedAt: new Date()
      })
      .where(eq(resumeShare.id, existing.id))
      .returning()
    return updated!
  }

  const token = randomBytes(18).toString('base64url')
  const [created] = await database.orm
    .insert(resumeShare)
    .values({
      resumeId,
      token,
      locale: input.locale,
      hideContact: input.hideContact,
      enabled: input.enabled,
      expiresAt
    })
    .returning()
  return created!
}

export async function deleteShare(database: Database, userId: string, resumeId: string) {
  await getOwnedResume(database, userId, resumeId)
  await database.orm.delete(resumeShare).where(eq(resumeShare.resumeId, resumeId))
}

export async function getShareByToken(database: Database, token: string, now = new Date()) {
  const [row] = await database.orm
    .select({ share: resumeShare, resume: { title: resume.title, document: resume.document, userId: resume.userId } })
    .from(resumeShare)
    .innerJoin(resume, eq(resume.id, resumeShare.resumeId))
    .where(eq(resumeShare.token, token))
  if (!row) return null
  const { share, resume: source } = row
  if (!share.enabled) return null
  if (share.expiresAt && share.expiresAt.getTime() <= now.getTime()) return null

  // 去掉所有不该公开的内容，而不是交给前端隐藏
  let document = keepVisibleContent(source.document)
  document = keepDocumentLocales(document, share.locale === 'both' ? document.locales : [share.locale])
  if (share.hideContact) document = hideDocumentContact(document)
  return {
    ownerId: source.userId,
    content: { title: source.title, locale: share.locale, hideContact: share.hideContact, document }
  }
}

export async function getSharedAsset(database: Database, token: string, assetId: string) {
  const share = await getShareByToken(database, token)
  if (!share) return null
  const used = share.content.document.modules.some(module =>
    module.type === 'basic' && module.items.some(item => item.avatarAssetId === assetId))
  if (!used) return null
  const [row] = await database.orm
    .select()
    .from(asset)
    .where(and(eq(asset.id, assetId), eq(asset.userId, share.ownerId)))
  return row ?? null
}

export async function listPublishedTemplates(database: Database) {
  return database.orm
    .select({
      id: template.id,
      title: template.title,
      description: template.description,
      tags: template.tags,
      document: template.document,
      sortOrder: template.sortOrder,
      updatedAt: template.updatedAt
    })
    .from(template)
    .where(eq(template.published, true))
    .orderBy(template.sortOrder, template.title)
}
