import { resolve } from 'node:path'
import { ConfigError, loadConfig, type AppConfig } from './config'
import { openDatabase, type Database } from './database/client'
import { deployTarget } from './deploy-target'
import { createMailer, type Mailer } from './mail'
import { openStorage, type Storage } from './storage/client'

export interface Services {
  config: AppConfig
  database: Database
  storage: Storage
  mailer: Mailer | null
}

let pending: Promise<Services> | undefined

async function start(): Promise<Services> {
  const config = loadConfig({ ...process.env, DEPLOY_TARGET: deployTarget })
  let storage: Storage
  try {
    storage = await openStorage(config.storage)
  } catch (error) {
    throw new ServiceInitError('文件存储', reasonOf(error))
  }
  let database: Database
  try {
    database = await openDatabase(config.database)
  } catch (error) {
    throw new ServiceInitError('数据库', reasonOf(error))
  }
  try {
    // Serverless 实例会并发启动，迁移改由部署流程单独执行
    if (!config.serverless) await database.migrate(resolve(process.env.MIGRATIONS_DIR || 'drizzle'))
  } catch (error) {
    await database.close()
    throw new ServiceInitError('数据库迁移', reasonOf(error))
  }
  const mailer = config.smtp ? createMailer(config.smtp) : null
  if (!config.auth.adminEmail && !config.auth.allowRegistration) {
    console.warn('[startup] 注册默认关闭且未设置 ADMIN_EMAIL，新用户无法注册；免登录编辑不受影响')
  }
  console.info(`[startup] 数据库=${database.kind} 文件存储=${storage.kind} 邮件=${mailer ? 'SMTP' : '未配置'}`)
  return { config, database, storage, mailer }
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

/** 只输出可公开的最短原因码：驱动错误可能含连接信息，绝不拼接原始消息。 */
function reasonOf(error: unknown): string {
  const chain = error as { code?: unknown, name?: unknown, cause?: { code?: unknown } }
  return String(chain?.code ?? chain?.cause?.code ?? chain?.name ?? 'UNKNOWN')
}

export class ServiceInitError extends Error {
  override name = 'ServiceInitError'
  constructor(service: string, reason: string) {
    super(`${service}初始化失败（${reason}）`)
  }
}

/** 输出给启动日志的简短说明。 */
export function describeStartupError(error: unknown): string {
  if (error instanceof ConfigError || error instanceof ServiceInitError) return error.message
  return `启动失败（${reasonOf(error)}）`
}
