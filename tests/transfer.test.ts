import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { is, sql } from 'drizzle-orm'
import { PgTable } from 'drizzle-orm/pg-core'
import { afterEach, beforeEach, expect, inject, it } from 'vitest'
import { loadConfig } from '../server/config'
import { openDatabase, type Database } from '../server/database/client'
import * as schema from '../server/database/schema'
import { openStorage } from '../server/storage/client'
import { TRANSFER_TABLES, transferDatabase, transferFiles } from '../server/transfer'
import { createEmptyDocument } from '../shared/utils/resume'

let root: string
const cleanups: (() => Promise<unknown>)[] = []

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'hershucv-transfer-'))
})
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
  await rm(root, { recursive: true, force: true, maxRetries: 5 })
})

async function local(name: string) {
  const database = await openDatabase({ kind: 'pglite', dataDir: join(root, name) })
  cleanups.push(() => database.close())
  await database.migrate('drizzle')
  return database
}

/** 其他测试共用同一个 PostgreSQL，因此新建独立的库。 */
async function postgres() {
  const url = new URL(inject('postgresUrl'))
  const admin = await openDatabase({ kind: 'postgres', url: url.href })
  cleanups.push(() => admin.close())
  const name = `transfer_${randomUUID().replaceAll('-', '')}`
  await admin.orm.execute(sql`create database ${sql.identifier(name)}`)
  cleanups.push(() => admin.orm.execute(sql`drop database ${sql.identifier(name)} with (force)`))
  url.pathname = `/${name}`
  const database = await openDatabase({ kind: 'postgres', url: url.href })
  cleanups.push(() => database.close())
  await database.migrate('drizzle')
  return database
}

async function dump(database: Database) {
  const result: unknown[] = []
  for (const table of TRANSFER_TABLES) {
    result.push((await database.orm.execute(sql`select to_jsonb(t) as row from ${table} t order by 1`) as unknown as { rows: unknown[] }).rows)
  }
  return result
}

async function seed(database: Database, users = 1) {
  const { orm } = database
  const ids = Array.from({ length: users }, (_, index) => `u${index}`)
  await orm.insert(schema.user).values(ids.map(id => ({ id, name: '许愿🌟', email: `${id}@example.com` })))
  await orm.insert(schema.account).values({ id: 'a', accountId: 'u0', providerId: 'credential', userId: 'u0', password: 'hash' })
  const [resume] = await orm.insert(schema.resume).values({ userId: 'u0', title: `引号'"\\ 换行\n`, document: createEmptyDocument(), revision: 7 }).returning()
  await orm.insert(schema.resumeShare).values({ resumeId: resume!.id, token: 'share-token' })
  await orm.insert(schema.asset).values([
    { userId: 'u0', key: 'avatars/a.png', contentType: 'image/png', size: 4 },
    { userId: 'u0', key: 'avatars/b.png', contentType: 'image/png', size: 1 }
  ])
  await orm.insert(schema.appSetting).values({ key: 'auth_secret', value: 'kept' })
  await orm.insert(schema.auditLog).values({ action: 'test', detail: { 数值: 1.5 } })
}

it('迁移清单覆盖全部数据表', () => {
  const tables = Object.values(schema).filter(value => is(value, PgTable))
  expect(new Set(TRANSFER_TABLES)).toEqual(new Set(tables))
})

it('PGlite → PostgreSQL → PGlite 往返后内容一致，超过一批的数据不丢失', async () => {
  const [first, middle, last] = [await local('first'), await postgres(), await local('last')]
  await seed(first, 120)
  const counts = await transferDatabase(first, middle)
  expect(counts).toMatchObject({ user: 120, resume: 1, resume_share: 1, asset: 2, app_setting: 1 })
  await transferDatabase(middle, last)
  expect(await dump(last)).toEqual(await dump(first))
  // 微秒没有被截断为毫秒
  const micros = async (database: Database) =>
    (await database.orm.execute(sql`select extract(epoch from created_at)::text as at from ${schema.resume}`) as unknown as { rows: unknown[] }).rows
  expect(await micros(middle)).toEqual(await micros(first))
})

it('目标非空或表结构不同则拒绝，不写入数据', async () => {
  const [source, target] = [await local('source'), await local('target')]
  await seed(source)
  await target.orm.insert(schema.appSetting).values({ key: 'existing', value: 1 })
  await expect(transferDatabase(source, target)).rejects.toThrow('app_setting 已有数据')
  expect(await target.orm.$count(schema.user)).toBe(0)

  await target.orm.delete(schema.appSetting)
  await source.orm.execute(sql`delete from drizzle.__drizzle_migrations where id = (select max(id) from drizzle.__drizzle_migrations)`)
  await expect(transferDatabase(source, target)).rejects.toThrow('表结构与当前版本不同')
  expect(await target.orm.$count(schema.user)).toBe(0)
})

it('本地文件与 S3 双向复制，缺少的文件会列出', async () => {
  const database = await local('files')
  await seed(database)
  const from = await openStorage({ kind: 'local', rootDir: join(root, 'from') })
  const s3 = await openStorage(loadConfig(inject('s3')).storage)
  const back = await openStorage({ kind: 'local', rootDir: join(root, 'back') })
  await s3.delete('avatars/a.png')
  await from.put('avatars/a.png', new Uint8Array([0, 255, 13, 10]), 'image/png')

  const expected = { copied: 1, missing: ['avatars/b.png'] }
  expect(await transferFiles(database, from, s3)).toEqual(expected)
  expect(await transferFiles(database, s3, back)).toEqual(expected)
  expect(await back.get('avatars/a.png')).toEqual(new Uint8Array([0, 255, 13, 10]))
  await s3.delete('avatars/a.png')
})
