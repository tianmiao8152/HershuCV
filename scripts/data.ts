// 数据维护命令，由 scripts/build-data.mjs 打包为 .output/server/data.mjs。用法见 docs/自部署.md。
import { access } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { ConfigError, loadConfig, type DatabaseConfig } from '../server/config'
import { openDatabase, type Database } from '../server/database/client'
import { openStorage } from '../server/storage/client'
import { transferDatabase, transferFiles, TransferError } from '../server/transfer'

const USAGE = `用法：node .output/server/data.mjs <命令>

  migrate   只执行数据库结构迁移（用于不会自动迁移的 Serverless 部署）
  database  把数据库内容复制到空的目标数据库
  files     按数据库中的记录，把文件复制到目标存储

目标使用 DATABASE_URL、S3_* 和 DATA_DIR。
来源使用同名但带 SOURCE_ 前缀的变量，未设置时为 DATA_DIR 下的本地数据。
运行前先停止站点。`

const migrations = resolve(process.env.MIGRATIONS_DIR || 'drizzle')
const opened: Database[] = []

async function open(config: DatabaseConfig, create = false) {
  if (config.kind === 'pglite' && !create) {
    await access(join(config.dataDir, 'PG_VERSION')).catch(() => {
      throw new TransferError(`${config.dataDir} 中没有数据库，请检查挂载的目录`)
    })
  }
  const database = await openDatabase(config)
  opened.push(database)
  return database
}

function sourceEnv() {
  const env: Record<string, string | undefined> = { DATA_DIR: process.env.SOURCE_DATA_DIR || process.env.DATA_DIR }
  for (const [key, value] of Object.entries(process.env)) {
    if (/^SOURCE_(DATABASE_URL|S3_\w+)$/.test(key)) env[key.slice('SOURCE_'.length)] = value
  }
  return env
}

async function run(command: string | undefined) {
  if (command !== 'migrate' && command !== 'database' && command !== 'files') {
    console.error(USAGE)
    return 2
  }
  const target = loadConfig(process.env)
  if (command === 'migrate') {
    await (await open(target.database, true)).migrate(migrations)
    console.info('数据库结构已是最新')
    return 0
  }

  const source = loadConfig(sourceEnv())
  if (command === 'database') {
    if (isDeepStrictEqual(source.database, target.database)) throw new TransferError('来源和目标是同一个数据库，请检查 DATABASE_URL 与 SOURCE_DATABASE_URL')
    const from = await open(source.database)
    const to = await open(target.database, true)
    await to.migrate(migrations)
    const counts = await transferDatabase(from, to)
    for (const [name, total] of Object.entries(counts)) console.info(`${name}: ${total}`)
    console.info('数据库迁移完成，来源数据未改动')
    return 0
  }

  if (isDeepStrictEqual(source.storage, target.storage)) throw new TransferError('来源和目标是同一个存储，请检查 S3_* 与 SOURCE_S3_*')
  const database = await open(target.database)
  const { copied, missing } = await transferFiles(database, await openStorage(source.storage), await openStorage(target.storage))
  console.info(`已复制并核对 ${copied} 个文件，来源文件未改动`)
  if (!missing.length) return 0
  console.error(`来源中缺少 ${missing.length} 个文件：\n${missing.join('\n')}`)
  return 1
}

/** 驱动错误可能包含连接信息或数据内容，只输出错误码。 */
function describe(error: unknown) {
  if (error instanceof ConfigError || error instanceof TransferError) return error.message
  const { code, name, cause } = error as { code?: unknown, name?: unknown, cause?: { code?: unknown } }
  return `执行失败（${String(code ?? cause?.code ?? name ?? 'UNKNOWN')}）`
}

let status: number
try {
  status = await run(process.argv[2])
} catch (error) {
  console.error(`[data] ${describe(error)}`)
  status = 1
}
for (const database of opened) await database.close().catch(() => undefined)
process.exit(status)
