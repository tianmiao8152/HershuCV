import { join, resolve } from 'node:path'
import { z } from 'zod'

const S3_REQUIRED = [
  'S3_ENDPOINT',
  'S3_REGION',
  'S3_BUCKET',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY'
] as const

const SMTP_REQUIRED = ['SMTP_HOST', 'SMTP_FROM'] as const
const GITHUB_KEYS = ['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET'] as const
const OAUTH_REQUIRED = [
  'OAUTH_CLIENT_ID',
  'OAUTH_CLIENT_SECRET',
  'OAUTH_AUTHORIZATION_URL',
  'OAUTH_TOKEN_URL',
  'OAUTH_USER_INFO_URL'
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

export interface SmtpConfig {
  host: string
  port: number
  secure: boolean
  user?: string
  password?: string
  from: string
}

export interface OAuthConfig {
  providerId: string
  name: string
  clientId: string
  clientSecret: string
  authorizationUrl: string
  tokenUrl: string
  userInfoUrl: string
  scopes: string[]
}

export interface AuthConfig {
  /** 未设置时从数据库读取或生成（保持零配置可启动） */
  secret?: string
  adminEmail?: string
  /** undefined 表示没有配置，由后台设置决定，默认关闭 */
  allowRegistration?: boolean
  requireEmailVerification: boolean
  github?: { clientId: string, clientSecret: string }
  oauth?: OAuthConfig
}

export interface AppConfig {
  serverless: boolean
  database: DatabaseConfig
  storage: StorageConfig
  smtp?: SmtpConfig
  auth: AuthConfig
  appUrl?: string
  /** 反向代理写入客户端 IP 的请求头，用于限流；未设置时使用连接地址 */
  trustedIpHeader?: string
}

export class ConfigError extends Error {
  override name = 'ConfigError'
}

const httpUrl = z.url({ protocol: /^https?$/ })

function parseBoolean(read: (key: string) => string | undefined, key: string, fallback: boolean): boolean {
  const value = read(key)
  if (value === undefined) return fallback
  if (value === 'true') return true
  if (value === 'false') return false
  throw new ConfigError(`${key} 只能是 true 或 false`)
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

  const smtp = parseSmtp(read)
  const auth = parseAuth(read, !!smtp)

  if (serverless) {
    const absent = [
      !url && 'DATABASE_URL',
      !anyS3 && 'S3_*',
      !smtp && 'SMTP_*'
    ].filter(Boolean)
    if (absent.length) {
      throw new ConfigError(`Serverless 部署必须使用外部服务，缺少：${absent.join('、')}`)
    }
  }

  let storage: StorageConfig = { kind: 'local', rootDir: join(dataDir, 'uploads') }
  if (anyS3) {
    const endpoint = httpUrl.safeParse(read('S3_ENDPOINT'))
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

  const appUrlText = read('APP_URL')
  if (appUrlText && !httpUrl.safeParse(appUrlText).success) {
    throw new ConfigError('APP_URL 必须是 http(s) 地址')
  }
  // 否则邮件和回调链接只能按请求的 Host 推断，可能被伪造
  if (!appUrlText && (smtp || auth.github || auth.oauth)) {
    throw new ConfigError('启用 SMTP 或第三方登录时必须配置 APP_URL')
  }

  // 由 Nuxt 直接读取，这里只检查格式
  const clarityId = read('NUXT_PUBLIC_CLARITY_PROJECT_ID')
  if (clarityId && !/^[a-z0-9]{6,20}$/.test(clarityId)) {
    throw new ConfigError('NUXT_PUBLIC_CLARITY_PROJECT_ID 只能包含 6 到 20 个小写字母和数字')
  }

  const trustedIpHeader = read('TRUSTED_IP_HEADER')?.toLowerCase()
  if (trustedIpHeader && !/^[a-z0-9-]+$/.test(trustedIpHeader)) {
    throw new ConfigError('TRUSTED_IP_HEADER 必须是合法的请求头名称')
  }

  return {
    serverless,
    database: url ? { kind: 'postgres', url } : { kind: 'pglite', dataDir: join(dataDir, 'pglite') },
    storage,
    smtp,
    auth,
    appUrl: appUrlText?.replace(/\/+$/, ''),
    trustedIpHeader
  }
}

function parseSmtp(read: (key: string) => string | undefined): SmtpConfig | undefined {
  const present = [...SMTP_REQUIRED, 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASSWORD']
    .filter(key => read(key))
  if (!present.length) return undefined

  const missing = SMTP_REQUIRED.filter(key => !read(key))
  if (missing.length) {
    throw new ConfigError(`SMTP 配置不完整，缺少：${missing.join('、')}`)
  }

  const portText = read('SMTP_PORT') ?? '587'
  if (!/^\d{1,5}$/.test(portText) || Number(portText) < 1 || Number(portText) > 65535) {
    throw new ConfigError('SMTP_PORT 必须是 1-65535 的整数')
  }
  const port = Number(portText)
  const secure = parseBoolean(read, 'SMTP_SECURE', port === 465)

  const user = read('SMTP_USER')
  const password = read('SMTP_PASSWORD')
  if (!!user !== !!password) {
    throw new ConfigError('SMTP_USER 与 SMTP_PASSWORD 必须同时配置')
  }

  const from = read('SMTP_FROM')!
  if (!/^[^<>@\s]+@[^<>@\s]+\.[^<>@\s]+$/.test(from) && !/^.+\s<[^<>@\s]+@[^<>@\s]+\.[^<>@\s]+>$/.test(from)) {
    throw new ConfigError('SMTP_FROM 必须是邮箱地址，如 noreply@example.com')
  }

  return { host: read('SMTP_HOST')!, port, secure, user, password, from }
}

function parseAuth(read: (key: string) => string | undefined, hasSmtp: boolean): AuthConfig {
  const secret = read('AUTH_SECRET')
  if (secret && secret.length < 32) {
    throw new ConfigError('AUTH_SECRET 至少需要 32 个字符')
  }

  const adminEmail = read('ADMIN_EMAIL')
  if (adminEmail && !z.email().safeParse(adminEmail).success) {
    throw new ConfigError('ADMIN_EMAIL 必须是合法的邮箱地址')
  }

  const requireEmailVerification = parseBoolean(read, 'AUTH_REQUIRE_EMAIL_VERIFICATION', hasSmtp)
  if (requireEmailVerification && !hasSmtp) {
    throw new ConfigError('AUTH_REQUIRE_EMAIL_VERIFICATION=true 时必须配置 SMTP')
  }

  const githubPresent = GITHUB_KEYS.filter(key => read(key))
  let github: AuthConfig['github']
  if (githubPresent.length) {
    const missing = GITHUB_KEYS.filter(key => !read(key))
    if (missing.length) {
      throw new ConfigError(`GitHub 登录配置不完整，缺少：${missing.join('、')}`)
    }
    github = { clientId: read('GITHUB_CLIENT_ID')!, clientSecret: read('GITHUB_CLIENT_SECRET')! }
  }

  const oauthPresent = [...OAUTH_REQUIRED, 'OAUTH_PROVIDER_ID', 'OAUTH_PROVIDER_NAME', 'OAUTH_SCOPES']
    .filter(key => read(key))
  let oauth: OAuthConfig | undefined
  if (oauthPresent.length) {
    const missing = OAUTH_REQUIRED.filter(key => !read(key))
    if (missing.length) {
      throw new ConfigError(`通用 OAuth 配置不完整，缺少：${missing.join('、')}`)
    }
    const providerId = (read('OAUTH_PROVIDER_ID') ?? 'oauth').toLowerCase()
    if (!/^[a-z][a-z0-9-]{1,31}$/.test(providerId)) {
      throw new ConfigError('OAUTH_PROVIDER_ID 只能包含小写字母、数字和连字符（2-32 位）')
    }
    if (providerId === 'github') {
      throw new ConfigError('OAUTH_PROVIDER_ID 不能使用 github，请改用 GITHUB_CLIENT_ID 配置 GitHub 登录')
    }
    for (const key of ['OAUTH_AUTHORIZATION_URL', 'OAUTH_TOKEN_URL', 'OAUTH_USER_INFO_URL'] as const) {
      if (!httpUrl.safeParse(read(key)).success) {
        throw new ConfigError(`${key} 必须是 http(s) 地址`)
      }
    }
    oauth = {
      providerId,
      name: read('OAUTH_PROVIDER_NAME') ?? providerId,
      clientId: read('OAUTH_CLIENT_ID')!,
      clientSecret: read('OAUTH_CLIENT_SECRET')!,
      authorizationUrl: read('OAUTH_AUTHORIZATION_URL')!,
      tokenUrl: read('OAUTH_TOKEN_URL')!,
      userInfoUrl: read('OAUTH_USER_INFO_URL')!,
      scopes: (read('OAUTH_SCOPES') ?? 'openid profile email').split(/[\s,]+/).filter(Boolean)
    }
  }

  return {
    secret,
    adminEmail,
    allowRegistration: read('AUTH_ALLOW_REGISTRATION') ? parseBoolean(read, 'AUTH_ALLOW_REGISTRATION', false) : undefined,
    requireEmailVerification,
    github,
    oauth
  }
}
