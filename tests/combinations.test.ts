import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import { loadConfig } from '../server/config'
import { openDatabase, type Database } from '../server/database/client'
import { appSetting } from '../server/database/schema'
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

  it.each(['../secret', 'a/../../b', '/etc/passwd', 'a\\b', '', 'a//b', 'C:/x'])('拒绝越界 key：%j', async (bad) => {
    await expect(storage.get(bad)).rejects.toThrow('非法的存储 key')
  })
})
