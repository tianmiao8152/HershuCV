import { join, resolve } from 'node:path'
import { z } from 'zod'

const S3_REQUIRED = [
  'S3_ENDPOINT',
  'S3_REGION',
  'S3_BUCKET',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY'
] as const

export type DatabaseConfig
  = | { kind: 'pglite', dataDir: string }
    | { kind: 'postgres', url: string }

export type StorageConfig
  = | { kind: 'local', rootDir: string }
    | {
      kind: 's3'
      endpoint: string
      region: string
      bucket: string
      accessKeyId: string
      secretAccessKey: string
      forcePathStyle: boolean
    }

export interface AppConfig {
  serverless: boolean
  database: DatabaseConfig
  storage: StorageConfig
}

export class ConfigError extends Error {
  override name = 'ConfigError'
}

/** 空字符串视为未配置，便于 docker compose 传入空变量。错误信息只包含变量名，不包含值。 */
export function loadConfig(env: Record<string, string | undefined>): AppConfig {
  const read = (key: string) => env[key]?.trim() || undefined
  const dataDir = resolve(read('DATA_DIR') ?? '/data')
  const target = read('DEPLOY_TARGET') ?? 'server'
  if (target !== 'server' && target !== 'edgeone') {
    throw new ConfigError('DEPLOY_TARGET 只能是 server 或 edgeone')
  }
  const serverless = target === 'edgeone'

  const url = read('DATABASE_URL')
  if (url && !/^postgres(ql)?:\/\//.test(url)) {
    throw new ConfigError('DATABASE_URL 必须以 postgres:// 或 postgresql:// 开头')
  }

  const missing = S3_REQUIRED.filter(key => !read(key))
  const anyS3 = missing.length < S3_REQUIRED.length || !!read('S3_FORCE_PATH_STYLE')
  if (anyS3 && missing.length) {
    throw new ConfigError(`S3 配置不完整，缺少：${missing.join('、')}`)
  }

  if (serverless) {
    const absent = [!url && 'DATABASE_URL', !anyS3 && 'S3_*'].filter(Boolean)
    if (absent.length) {
      throw new ConfigError(`Serverless 部署必须使用外部服务，缺少：${absent.join('、')}`)
    }
  }

  let storage: StorageConfig = { kind: 'local', rootDir: join(dataDir, 'uploads') }
  if (anyS3) {
    const endpoint = z.url({ protocol: /^https?$/ }).safeParse(read('S3_ENDPOINT'))
    if (!endpoint.success) throw new ConfigError('S3_ENDPOINT 必须是 http(s) 地址')
    const pathStyle = read('S3_FORCE_PATH_STYLE') ?? 'false'
    if (pathStyle !== 'true' && pathStyle !== 'false') {
      throw new ConfigError('S3_FORCE_PATH_STYLE 只能是 true 或 false')
    }
    storage = {
      kind: 's3',
      endpoint: endpoint.data,
      region: read('S3_REGION')!,
      bucket: read('S3_BUCKET')!,
      accessKeyId: read('S3_ACCESS_KEY_ID')!,
      secretAccessKey: read('S3_SECRET_ACCESS_KEY')!,
      forcePathStyle: pathStyle === 'true'
    }
  }

  return {
    serverless,
    database: url ? { kind: 'postgres', url } : { kind: 'pglite', dataDir: join(dataDir, 'pglite') },
    storage
  }
}
