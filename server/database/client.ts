import { mkdir } from 'node:fs/promises'
import { sql } from 'drizzle-orm'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import type { PoolClient } from 'pg'
import type { DatabaseConfig } from '../config'
import * as schema from './schema'

export interface Database {
  kind: DatabaseConfig['kind']
  orm: PgDatabase<PgQueryResultHKT, typeof schema>
  migrate(folder: string): Promise<void>
  close(): Promise<void>
}

const CONNECT_TIMEOUT = 4_000
const CONNECT_ATTEMPTS = 3

/** 只判断网络中断和超时；密码错误、拒绝连接等重试也没有用。 */
function isTransient(error: Error & { code?: string }) {
  return ['ETIMEDOUT', 'ECONNRESET', 'EPIPE'].includes(error.code ?? '') || /timeout|terminated/i.test(error.message)
}

/** 打开并立即探测连接；失败时抛错，绝不切换到另一种数据库。 */
export async function openDatabase(config: DatabaseConfig): Promise<Database> {
  if (config.kind === 'postgres') {
    const [{ default: pg }, { drizzle }, { migrate }] = await Promise.all([
      import('pg'),
      import('drizzle-orm/node-postgres'),
      import('drizzle-orm/node-postgres/migrator')
    ])
    const pool = new pg.Pool({ connectionString: config.url, max: 5, connectionTimeoutMillis: CONNECT_TIMEOUT, keepAlive: true })
    // 公网连接偶尔建立超时。取得连接前 SQL 还没有发出，重试不会重复写入
    const connect = pool.connect.bind(pool)
    const connectWithRetry = async () => {
      for (let attempt = 1; ; attempt++) {
        try {
          return await connect()
        } catch (error) {
          if (attempt >= CONNECT_ATTEMPTS || !isTransient(error as Error)) throw error
          console.warn(`[database] 连接超时或中断，第 ${attempt} 次重试`)
        }
      }
    }
    type Done = (error: Error | undefined, client?: PoolClient, release?: PoolClient['release']) => void
    pool.connect = ((done?: Done) => {
      if (!done) return connectWithRetry()
      connectWithRetry().then(client => done(undefined, client, client.release), done)
    }) as typeof pool.connect
    // 空闲连接被服务端断开时 pg 会触发 error，不监听会使进程崩溃
    pool.on('error', error => console.error('[database] 空闲连接异常：', error.message))
    const orm = drizzle(pool, { schema })
    try {
      await orm.execute(sql`select 1`)
    } catch (error) {
      await pool.end()
      throw error
    }
    return {
      kind: 'postgres',
      orm,
      migrate: folder => migrate(orm, { migrationsFolder: folder }),
      close: () => pool.end()
    }
  }

  const [{ PGlite }, { drizzle }, { migrate }] = await Promise.all([
    import('@electric-sql/pglite'),
    import('drizzle-orm/pglite'),
    import('drizzle-orm/pglite/migrator')
  ])
  await mkdir(config.dataDir, { recursive: true })
  const client = await PGlite.create(config.dataDir)
  const orm = drizzle(client, { schema })
  return {
    kind: 'pglite',
    orm,
    migrate: folder => migrate(orm, { migrationsFolder: folder }),
    close: () => client.close()
  }
}
