import { asc, gt, sql } from 'drizzle-orm'
import { getTableConfig } from 'drizzle-orm/pg-core'
import type { Database } from './database/client'
import * as schema from './database/schema'
import type { Storage } from './storage/client'

/** 可以直接展示给操作者的错误，不含连接信息和用户数据。 */
export class TransferError extends Error {
  override name = 'TransferError'
}

/** 按外键依赖排序：被引用的表在前。 */
export const TRANSFER_TABLES = [
  schema.user,
  schema.session,
  schema.account,
  schema.verification,
  schema.resume,
  schema.resumeShare,
  schema.template,
  schema.asset,
  schema.appSetting,
  schema.auditLog,
  schema.rateLimit
]

const BATCH = 50

type Executor = Pick<Database['orm'], 'execute'>

async function rowsOf<T>(executor: Executor, query: ReturnType<typeof sql>): Promise<T[]> {
  return (await executor.execute(query) as unknown as { rows: T[] }).rows
}

async function migrationsOf(database: Database): Promise<string> {
  const [table] = await rowsOf<{ found: boolean }>(database.orm, sql`select to_regclass('drizzle.__drizzle_migrations') is not null as found`)
  if (!table!.found) return ''
  return (await rowsOf<{ hash: string }>(database.orm, sql`select hash from drizzle.__drizzle_migrations order by id`)).map(row => row.hash).join()
}

/**
 * 把全部数据复制到已迁移的空数据库。写入在一个事务内完成，失败时目标库保持为空；来源只读。
 * 行以 JSON 文本传递，不经过 JS 的日期和数字类型，避免丢失精度。
 */
export async function transferDatabase(source: Database, target: Database): Promise<Record<string, number>> {
  if (await migrationsOf(source) !== await migrationsOf(target)) {
    throw new TransferError('来源数据库的表结构与当前版本不同，请先用当前版本启动一次来源站点，再迁移')
  }
  const counts: Record<string, number> = {}
  await target.orm.transaction(async (to) => {
    for (const table of TRANSFER_TABLES) {
      const [row] = await rowsOf<{ used: boolean }>(to, sql`select exists(select 1 from ${table}) as used`)
      if (row!.used) throw new TransferError(`目标数据库不是空的（${getTableConfig(table).name} 已有数据），未做任何修改`)
    }
    await source.orm.transaction(async (from) => {
      for (const table of TRANSFER_TABLES) {
        const { name, columns } = getTableConfig(table)
        const key = sql.identifier(columns.find(column => column.primary)!.name)
        let copied = 0
        while (true) {
          const rows = await rowsOf<{ row: string }>(from, sql`select to_jsonb(t)::text as row from ${table} t order by ${key} limit ${BATCH} offset ${copied}`)
          if (!rows.length) break
          const json = `[${rows.map(item => item.row).join()}]`
          await to.execute(sql`insert into ${table} select * from jsonb_populate_recordset(null::${table}, ${json}::jsonb)`)
          copied += rows.length
        }
        const [written] = await rowsOf<{ total: number }>(to, sql`select count(*)::int as total from ${table}`)
        if (written!.total !== copied) throw new TransferError(`${name} 的行数不一致，已撤销`)
        counts[name] = copied
      }
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' })
  })
  return counts
}

export interface FileTransferResult {
  copied: number
  /** 数据库有记录但来源中不存在的文件 */
  missing: string[]
}

/** 按数据库中的文件记录逐个复制并读回比较。来源不变，可以重复执行。 */
export async function transferFiles(database: Database, source: Storage, target: Storage): Promise<FileTransferResult> {
  const result: FileTransferResult = { copied: 0, missing: [] }
  let last: string | undefined
  while (true) {
    const files = await database.orm.select({ key: schema.asset.key, contentType: schema.asset.contentType })
      .from(schema.asset)
      .where(last === undefined ? undefined : gt(schema.asset.key, last))
      .orderBy(asc(schema.asset.key))
      .limit(BATCH)
    if (!files.length) return result
    for (const { key, contentType } of files) {
      const body = await source.get(key)
      if (!body) {
        result.missing.push(key)
        continue
      }
      await target.put(key, body, contentType)
      const saved = await target.get(key)
      if (!saved || Buffer.compare(body, saved)) throw new TransferError(`文件 ${key} 写入后内容不一致`)
      result.copied++
    }
    last = files.at(-1)!.key
  }
}
