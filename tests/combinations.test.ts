import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import { createTemplate, deleteTemplate, getStats, listAllTemplates, listAudit, listUsers, saveSiteSettings, updateTemplate, updateUser } from '../server/admin-service'
import { loadConfig } from '../server/config'
import { openDatabase, type Database } from '../server/database/client'
import {
  account,
  appSetting,
  asset,
  auditLog,
  rateLimit,
  resume,
  resumeShare,
  session,
  template,
  user,
  verification
} from '../server/database/schema'
import { consumeRateLimit } from '../server/rate-limit'
import { createResumeFor, deleteOwnedResume, getOwnedResume, listResumes, NotFoundError, updateOwnedResume } from '../server/resume-service'
import { getSiteSettings } from '../server/site-settings'
import type { ResumeDocument } from '../shared/schemas/resume'
import { createEmptyDocument } from '../shared/utils/resume'
import { openStorage, type Storage } from '../server/storage/client'

const combinations = [
  { database: 'pglite', storage: 'local' },
  { database: 'pglite', storage: 's3' },
  { database: 'postgres', storage: 'local' },
  { database: 'postgres', storage: 's3' }
] as const

describe.each(combinations)('$database + $storage', (combination) => {
  const key = `test-${randomUUID()}`
  let dataDir: string
  let database: Database
  let storage: Storage

  beforeAll(async () => {
    dataDir = await mkdtemp(join(tmpdir(), 'hershucv-'))
    const config = loadConfig({
      DATA_DIR: dataDir,
      ...(combination.database === 'postgres' && { DATABASE_URL: inject('postgresUrl') }),
      ...(combination.storage === 's3' && inject('s3'))
    })
    database = await openDatabase(config.database)
    await database.migrate('drizzle')
    storage = await openStorage(config.storage)
  })

  afterAll(async () => {
    await database?.close()
    await rm(dataDir, { recursive: true, force: true, maxRetries: 5 })
  })

  it('按环境变量选中对应实现', () => {
    expect(database.kind).toBe(combination.database)
    expect(storage.kind).toBe(combination.storage)
  })

  it('迁移可重复执行', async () => {
    await expect(database.migrate('drizzle')).resolves.toBeUndefined()
  })

  it('读写 jsonb、中文与带时区时间', async () => {
    const value = { 名称: '许愿🌟', nested: [1, null, { ok: true }] }
    await database.orm.insert(appSetting).values({ key, value })
    const [row] = await database.orm.select().from(appSetting).where(eq(appSetting.key, key))
    expect(row!.value).toEqual(value)
    expect(row!.updatedAt).toBeInstanceOf(Date)
    expect(Math.abs(row!.updatedAt.getTime() - Date.now())).toBeLessThan(60_000)
  })

  it('唯一约束生效，事务失败时回滚', async () => {
    const other = `${key}-tx`
    await expect(database.orm.transaction(async (tx) => {
      await tx.insert(appSetting).values({ key: other, value: 1 })
      await tx.insert(appSetting).values({ key, value: 2 })
    })).rejects.toMatchObject({ cause: { code: '23505' } })
    expect(await database.orm.select().from(appSetting).where(eq(appSetting.key, other))).toHaveLength(0)
  })

  it('文件可写入、覆盖、读取和删除', async () => {
    const file = `avatars/${randomUUID()}.bin`
    expect(await storage.get(file)).toBeNull()
    await storage.put(file, new Uint8Array([0, 255, 13, 10]), 'application/octet-stream')
    expect(await storage.get(file)).toEqual(new Uint8Array([0, 255, 13, 10]))
    await storage.put(file, new Uint8Array([7]), 'application/octet-stream')
    expect(await storage.get(file)).toEqual(new Uint8Array([7]))
    await storage.delete(file)
    await storage.delete(file)
    expect(await storage.get(file)).toBeNull()
  })

  it('限流：并发计数准确，窗口过期后重新开始', async () => {
    const limitKey = `limit-${randomUUID()}`
    const results = await Promise.all(Array.from({ length: 6 }, () => consumeRateLimit(database, limitKey, 4, 60)))
    expect(results.filter(result => result.allowed)).toHaveLength(4)
    await database.orm.update(rateLimit).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(rateLimit.key, limitKey))
    expect(await consumeRateLimit(database, limitKey, 4, 60)).toMatchObject({ allowed: true, remaining: 3 })
  })

  it('简历按所有者隔离，旧版本不能覆盖', async () => {
    const [owner, other] = [`o-${randomUUID()}`, `x-${randomUUID()}`]
    await database.orm.insert(user).values([owner, other].map(id => ({ id, name: id, email: `${id}@example.com` })))
    const created = await createResumeFor(database, owner, { title: '原件' })
    await expect(getOwnedResume(database, other, created.id)).rejects.toBeInstanceOf(NotFoundError)
    await expect(updateOwnedResume(database, other, created.id, { title: 'x', revision: 1 })).rejects.toBeInstanceOf(NotFoundError)
    await expect(deleteOwnedResume(database, other, created.id)).rejects.toBeInstanceOf(NotFoundError)
    await expect(createResumeFor(database, other, { copyResumeId: created.id })).rejects.toBeInstanceOf(NotFoundError)

    const saves = await Promise.allSettled([1, 2, 3].map(index => updateOwnedResume(database, owner, created.id, { title: `t${index}`, revision: 1 })))
    expect(saves.filter(save => save.status === 'fulfilled')).toHaveLength(1)
    expect((await listResumes(database, owner))[0]).toMatchObject({ revision: 2, template: 'simple' })
  })

  const document: ResumeDocument = {
    schemaVersion: 1,
    template: 'simple',
    locales: ['zh', 'en'],
    modules: [{ id: 'basic', type: 'basic', title: { zh: '基本信息', en: 'Basic' }, visible: true, items: [] }],
    style: { themeColor: '#4080ff' }
  }

  it('全部业务表可写入并应用默认值', async () => {
    const orm = database.orm
    const userId = `u-${randomUUID()}`
    const email = `${userId}@example.com`
    const expiresAt = new Date(Date.now() + 60_000)
    await orm.insert(user).values({ id: userId, name: '测试用户', email })
    const [u] = await orm.select().from(user).where(eq(user.id, userId))
    expect(u).toMatchObject({ email, role: 'user', disabled: false, emailVerified: false })

    await orm.insert(session).values({ id: `s-${userId}`, token: randomUUID(), userId, expiresAt })
    await orm.insert(account).values({ id: `a-${userId}`, accountId: email, providerId: 'credential', userId, password: 'hash' })
    await orm.insert(verification).values({ id: `v-${userId}`, identifier: email, value: 'code', expiresAt })

    const [r] = await orm.insert(resume).values({ userId, title: '未命名简历', document }).returning()
    expect(r!.revision).toBe(1)
    expect(r!.document).toEqual(document)
    expect(r!.id).toMatch(/^[0-9a-f-]{36}$/)

    const share = await orm.insert(resumeShare).values({ resumeId: r!.id, token: randomUUID() }).returning()
    expect(share[0]).toMatchObject({ locale: 'both', hideContact: false, enabled: true, expiresAt: null })

    const [tpl] = await orm.insert(template).values({ title: '空白模板', document }).returning()
    expect(tpl).toMatchObject({ tags: [], published: false, sortOrder: 0, description: '' })

    const [file] = await orm.insert(asset).values({
      userId,
      key: `avatars/${randomUUID()}.png`,
      contentType: 'image/png',
      size: 3
    }).returning()
    expect(file!.id).toMatch(/^[0-9a-f-]{36}$/)

    const [log] = await orm.insert(auditLog).values({ adminId: userId, action: 'test.run' }).returning()
    expect(log!.detail).toEqual({})

    await orm.insert(rateLimit).values({ key: `rate:${key}`, expiresAt })
    const [bucket] = await orm.select().from(rateLimit).where(eq(rateLimit.key, `rate:${key}`))
    expect(bucket!.count).toBe(0)
  })

  it('后台：统计、搜索、禁用、模板、设置与操作记录，且不含简历标题和正文', async () => {
    const orm = database.orm
    const [admin, member] = [`adm-${randomUUID()}`, `mem_${randomUUID()}`]
    await orm.insert(user).values([admin, member].map(id => ({ id, name: id, email: `${id}@example.com` })))
    await orm.insert(session).values({ id: `s-${member}`, token: randomUUID(), userId: member, expiresAt: new Date(Date.now() + 60_000) })
    await createResumeFor(database, member, { title: '机密标题' })

    const stats = await getStats(database)
    expect(stats.trend).toHaveLength(14)
    expect(stats.trend.at(-1)!.resumes).toBeGreaterThan(0)
    const found = await listUsers(database, member.toUpperCase(), 1)
    expect(found).toMatchObject({ total: 1, items: [{ id: member, resumes: 1 }] })
    expect(JSON.stringify([stats, found])).not.toContain('机密标题')
    // 通配符按普通字符处理
    expect((await listUsers(database, member.replace('mem_', 'mem%'), 1)).total).toBe(0)

    await updateUser(database, admin, member, { disabled: true })
    expect(await orm.select().from(session).where(eq(session.userId, member))).toHaveLength(0)
    await expect(updateUser(database, admin, 'missing', { role: 'admin' })).rejects.toBeInstanceOf(NotFoundError)

    const withAvatar = createEmptyDocument()
    for (const module of withAvatar.modules) if (module.type === 'basic') module.items[0]!.avatarAssetId = randomUUID()
    const created = await createTemplate(database, admin, { title: '模板', description: '', tags: ['a'], published: false, sortOrder: 1, document: withAvatar })
    expect(created.document.modules[0]!.items[0]).toMatchObject({ avatarAssetId: null })
    expect(await updateTemplate(database, admin, created.id, { published: true })).toMatchObject({ published: true, title: '模板' })
    await deleteTemplate(database, admin, created.id)
    expect((await listAllTemplates(database)).some(row => row.id === created.id)).toBe(false)

    await saveSiteSettings(database, admin, { allowRegistration: false, announcement: '维护' })
    expect(await getSiteSettings(database)).toEqual({ allowRegistration: false, announcement: '维护' })
    await saveSiteSettings(database, admin, { allowRegistration: true, announcement: '' })
    const actions = (await listAudit(database)).filter(row => row.admin === `${admin}@example.com`).map(row => row.action)
    expect(actions.sort()).toEqual(['settings.update', 'settings.update', 'template.create', 'template.delete', 'template.update', 'user.update'])
  })

  it('同一简历只能有一个分享，唯一约束生效', async () => {
    const orm = database.orm
    const userId = `u-${randomUUID()}`
    await orm.insert(user).values({ id: userId, name: '分享用户', email: `${userId}@example.com` })
    const [r] = await orm.insert(resume).values({ userId, title: '分享', document }).returning()
    await orm.insert(resumeShare).values({ resumeId: r!.id, token: randomUUID() })
    await expect(orm.insert(resumeShare).values({ resumeId: r!.id, token: randomUUID() }))
      .rejects.toMatchObject({ cause: { code: '23505' } })
  })

  it('删除用户会级联清理会话、简历、分享与文件记录', async () => {
    const orm = database.orm
    const userId = `u-${randomUUID()}`
    await orm.insert(user).values({ id: userId, name: '级联用户', email: `${userId}@example.com` })
    await orm.insert(session).values({ id: `s-${userId}`, token: randomUUID(), userId, expiresAt: new Date(Date.now() + 60_000) })
    await orm.insert(account).values({ id: `a-${userId}`, accountId: userId, providerId: 'credential', userId })
    const [r] = await orm.insert(resume).values({ userId, title: '级联', document }).returning()
    await orm.insert(resumeShare).values({ resumeId: r!.id, token: randomUUID() })
    await orm.insert(asset).values({ userId, key: `avatars/${randomUUID()}.png`, contentType: 'image/png', size: 1 })

    await orm.delete(user).where(eq(user.id, userId))
    expect(await orm.select().from(resume).where(eq(resume.id, r!.id))).toHaveLength(0)
    expect(await orm.select().from(session).where(eq(session.userId, userId))).toHaveLength(0)
    expect(await orm.select().from(account).where(eq(account.userId, userId))).toHaveLength(0)
    expect(await orm.select().from(asset).where(eq(asset.userId, userId))).toHaveLength(0)
    expect(await orm.select().from(resumeShare).where(eq(resumeShare.resumeId, r!.id))).toHaveLength(0)
  })

  it.each(['../secret', 'a/../../b', '/etc/passwd', 'a\\b', '', 'a//b', 'C:/x'])('拒绝越界 key：%j', async (bad) => {
    await expect(storage.get(bad)).rejects.toThrow('非法的存储 key')
  })
})
