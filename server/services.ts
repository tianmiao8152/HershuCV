import { resolve } from 'node:path'
import { ConfigError, loadConfig } from './config'
import { openDatabase, type Database } from './database/client'
import { deployTarget } from './deploy-target'
import { openStorage, type Storage } from './storage/client'

export interface Services {
  database: Database
  storage: Storage
}

let pending: Promise<Services> | undefined

async function start(): Promise<Services> {
  const config = loadConfig({ ...process.env, DEPLOY_TARGET: deployTarget })
  const storage = await openStorage(config.storage)
  const database = await openDatabase(config.database)
  try {
    // Serverless 实例会并发启动，迁移改由部署流程单独执行
    if (!config.serverless) await database.migrate(resolve(process.env.MIGRATIONS_DIR || 'drizzle'))
  } catch (error) {
    await database.close()
    throw error
  }
  console.info(`[startup] 数据库=${database.kind} 文件存储=${storage.kind}`)
  return { database, storage }
}

/** 每个进程只初始化一次；失败后允许 Serverless 的下一次请求重试。 */
export function useServices(): Promise<Services> {
  pending ??= start().catch((error) => {
    pending = undefined
    throw error
  })
  return pending
}

export async function closeServices() {
  const services = await pending?.catch(() => undefined)
  pending = undefined
  await services?.database.close()
}

/** 只输出可公开的原因：驱动错误可能含连接信息，因此仅保留错误码。 */
export function describeStartupError(error: unknown): string {
  if (error instanceof ConfigError) return error.message
  const chain = error as { code?: unknown, name?: unknown, cause?: { code?: unknown } }
  return `依赖服务初始化失败（${String(chain?.code ?? chain?.cause?.code ?? chain?.name ?? 'UNKNOWN')}）`
}
