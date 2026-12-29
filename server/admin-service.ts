import { count, desc, eq, gte, ilike, or, sql, sum } from 'drizzle-orm'
import type { SiteSettings } from '../shared/schemas/admin'
import type { ResumeDocument } from '../shared/schemas/resume'
import type { Database } from './database/client'
import { appSetting, asset, auditLog, resume, resumeShare, session, template, user } from './database/schema'
import { NotFoundError } from './resume-service'
import { SITE_KEY } from './site-settings'

// 隐私边界：本文件只返回数量等元数据，不读取用户的简历标题和正文。

type Transaction = Parameters<Parameters<Database['orm']['transaction']>[0]>[0]

function audit(tx: Transaction, adminId: string, action: string, targetType: string, targetId: string | null, detail: Record<string, unknown> = {}) {
  return tx.insert(auditLog).values({ adminId, action, targetType, targetId, detail })
}

export const USERS_PAGE_SIZE = 20
const TREND_DAYS = 14
const DAY = 86_400_000

export async function getStats(database: Database, now = new Date()) {
  const { orm } = database
  const since = new Date(Math.floor(now.getTime() / DAY) * DAY - (TREND_DAYS - 1) * DAY)
  const daily = async (table: typeof user | typeof resume) => {
    const day = sql<string>`to_char(${table.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`
    const rows = await orm.select({ day, total: count() }).from(table).where(gte(table.createdAt, since)).groupBy(sql`1`)
    return new Map(rows.map(row => [row.day, row.total]))
  }
  const [users, disabledUsers, resumes, activeShares, templates, files, newUsers, newResumes] = await Promise.all([
    orm.$count(user),
    orm.$count(user, eq(user.disabled, true)),
    orm.$count(resume),
    orm.$count(resumeShare, eq(resumeShare.enabled, true)),
    orm.$count(template, eq(template.published, true)),
    orm.select({ total: count(), bytes: sum(asset.size) }).from(asset),
    daily(user),
    daily(resume)
  ])
  return {
    users,
    disabledUsers,
    resumes,
    activeShares,
    templates,
    files: files[0]!.total,
    fileBytes: Number(files[0]!.bytes ?? 0),
    trend: Array.from({ length: TREND_DAYS }, (_, index) => {
      const day = new Date(since.getTime() + index * DAY).toISOString().slice(0, 10)
      return { day, users: newUsers.get(day) ?? 0, resumes: newResumes.get(day) ?? 0 }
    })
  }
}

export async function listUsers(database: Database, query: string, page: number) {
  const pattern = `%${query.replace(/[\\%_]/g, '\\$&')}%`
  const where = query ? or(ilike(user.email, pattern), ilike(user.name, pattern)) : undefined
  const [items, total] = await Promise.all([
    database.orm
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
        role: user.role,
        disabled: user.disabled,
        createdAt: user.createdAt,
        resumes: count(resume.id)
      })
      .from(user)
      .leftJoin(resume, eq(resume.userId, user.id))
      .where(where)
      .groupBy(user.id)
      .orderBy(desc(user.createdAt), user.id)
      .limit(USERS_PAGE_SIZE)
      .offset((page - 1) * USERS_PAGE_SIZE),
    database.orm.$count(user, where)
  ])
  return { items, total, pageSize: USERS_PAGE_SIZE }
}

export async function updateUser(database: Database, adminId: string, id: string, input: { role?: 'user' | 'admin', disabled?: boolean }) {
  await database.orm.transaction(async (tx) => {
    const updated = await tx.update(user).set({ ...input, updatedAt: new Date() }).where(eq(user.id, id)).returning({ id: user.id })
    if (!updated.length) throw new NotFoundError('用户不存在')
    // 禁用后立即退出所有设备
    if (input.disabled) await tx.delete(session).where(eq(session.userId, id))
    await audit(tx, adminId, 'user.update', 'user', id, input)
  })
}

export function listAllTemplates(database: Database) {
  return database.orm.select().from(template).orderBy(template.sortOrder, template.title)
}

/** 头像属于个人文件，不随模板公开。 */
function withoutAvatar(document: ResumeDocument): ResumeDocument {
  return {
    ...document,
    modules: document.modules.map(module => module.type === 'basic'
      ? { ...module, items: module.items.map(item => ({ ...item, avatarAssetId: null })) }
      : module)
  }
}

export interface TemplateInput {
  title: string
  description: string
  tags: string[]
  published: boolean
  sortOrder: number
  document: ResumeDocument
}

export async function createTemplate(database: Database, adminId: string, input: TemplateInput) {
  return database.orm.transaction(async (tx) => {
    const [row] = await tx.insert(template).values({ ...input, document: withoutAvatar(input.document) }).returning()
    await audit(tx, adminId, 'template.create', 'template', row!.id, { title: row!.title })
    return row!
  })
}

export async function updateTemplate(database: Database, adminId: string, id: string, input: Partial<TemplateInput>) {
  return database.orm.transaction(async (tx) => {
    const [row] = await tx.update(template)
      .set({ ...input, ...(input.document && { document: withoutAvatar(input.document) }), updatedAt: new Date() })
      .where(eq(template.id, id))
      .returning()
    if (!row) throw new NotFoundError('模板不存在')
    await audit(tx, adminId, 'template.update', 'template', id, { title: row.title, fields: Object.keys(input) })
    return row
  })
}

export async function deleteTemplate(database: Database, adminId: string, id: string) {
  await database.orm.transaction(async (tx) => {
    const [row] = await tx.delete(template).where(eq(template.id, id)).returning({ title: template.title })
    if (!row) throw new NotFoundError('模板不存在')
    await audit(tx, adminId, 'template.delete', 'template', id, { title: row.title })
  })
}

export async function saveSiteSettings(database: Database, adminId: string, value: SiteSettings) {
  await database.orm.transaction(async (tx) => {
    await tx.insert(appSetting).values({ key: SITE_KEY, value })
      .onConflictDoUpdate({ target: appSetting.key, set: { value, updatedAt: new Date() } })
    await audit(tx, adminId, 'settings.update', 'settings', SITE_KEY, value)
  })
}

export function listAudit(database: Database) {
  return database.orm
    .select({
      id: auditLog.id,
      action: auditLog.action,
      targetId: auditLog.targetId,
      detail: auditLog.detail,
      createdAt: auditLog.createdAt,
      admin: user.email
    })
    .from(auditLog)
    .leftJoin(user, eq(user.id, auditLog.adminId))
    .orderBy(desc(auditLog.createdAt))
    .limit(50)
}
