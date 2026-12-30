import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadConfig } from '../server/config'

const s3 = {
  S3_ENDPOINT: 'https://s3.example.com',
  S3_REGION: 'r',
  S3_BUCKET: 'b',
  S3_ACCESS_KEY_ID: 'id',
  S3_SECRET_ACCESS_KEY: 'very-secret'
}
const DATABASE_URL = 'postgres://u:pw@host/db'
const APP_URL = 'https://cv.example.com'
const smtp = { SMTP_HOST: 'smtp.example.com', SMTP_FROM: 'noreply@example.com' }
const oauth = {
  APP_URL,
  OAUTH_CLIENT_ID: 'id',
  OAUTH_CLIENT_SECRET: 'very-secret',
  OAUTH_AUTHORIZATION_URL: 'https://id.example.com/authorize',
  OAUTH_TOKEN_URL: 'https://id.example.com/token',
  OAUTH_USER_INFO_URL: 'https://id.example.com/userinfo'
}

describe('loadConfig', () => {
  it('零配置使用 /data 下的 PGlite 和本地目录', () => {
    const config = loadConfig({})
    expect(config.database).toEqual({ kind: 'pglite', dataDir: join(resolve('/data'), 'pglite') })
    expect(config.storage).toEqual({ kind: 'local', rootDir: join(resolve('/data'), 'uploads') })
  })

  it('空字符串等同未配置', () => {
    const config = loadConfig({ DATABASE_URL: ' ', S3_ENDPOINT: '', S3_FORCE_PATH_STYLE: '' })
    expect(config.database.kind).toBe('pglite')
    expect(config.storage.kind).toBe('local')
  })

  it.each(Object.keys(s3))('缺少 %s 时报错，且不泄露密钥', (key) => {
    const run = () => loadConfig({ ...s3, [key]: '' })
    expect(run).toThrow(key)
    expect(run).not.toThrow('very-secret')
  })

  it('非法 DATABASE_URL 报错且不回显内容', () => {
    const run = () => loadConfig({ DATABASE_URL: 'mysql://u:pw@host/db' })
    expect(run).toThrow('DATABASE_URL')
    expect(run).not.toThrow('pw@host')
  })

  it('EdgeOne 部署必须配置数据库、对象存储和邮件', () => {
    expect(() => loadConfig({ DEPLOY_TARGET: 'edgeone' })).toThrow('DATABASE_URL、S3_*、SMTP_*')
    expect(() => loadConfig({ DEPLOY_TARGET: 'edgeone', DATABASE_URL })).toThrow('S3_*')
    expect(() => loadConfig({ DEPLOY_TARGET: 'edgeone', ...s3 })).toThrow('DATABASE_URL')
    expect(() => loadConfig({ DEPLOY_TARGET: 'edgeone', DATABASE_URL, ...s3 })).toThrow('SMTP_*')
    expect(loadConfig({ DEPLOY_TARGET: 'edgeone', DATABASE_URL, ...s3, ...smtp, APP_URL }).serverless).toBe(true)
  })

  it('账号默认值：不开放注册，配置 SMTP 后才要求验证邮箱', () => {
    expect(loadConfig({}).auth).toMatchObject({ allowRegistration: undefined, requireEmailVerification: false })
    expect(loadConfig({ ...smtp, APP_URL }).auth.requireEmailVerification).toBe(true)
    expect(loadConfig({ ...smtp, APP_URL, AUTH_REQUIRE_EMAIL_VERIFICATION: 'false' }).auth.requireEmailVerification).toBe(false)
    expect(loadConfig({ AUTH_ALLOW_REGISTRATION: 'false' }).auth.allowRegistration).toBe(false)
    expect(loadConfig({ AUTH_ALLOW_REGISTRATION: 'true' }).auth.allowRegistration).toBe(true)
    expect(loadConfig({ AUTH_ALLOW_REGISTRATION: ' ' }).auth.allowRegistration).toBeUndefined()
    expect(loadConfig({ ...smtp, APP_URL, SMTP_PORT: '465' }).smtp).toMatchObject({ port: 465, secure: true })
  })

  it.each<[string, Record<string, string>, string]>([
    ['SMTP 缺少发件人', { SMTP_HOST: 'h' }, 'SMTP_FROM'],
    ['SMTP 只有密码', { ...smtp, SMTP_PASSWORD: 'very-secret' }, 'SMTP_USER'],
    ['SMTP 端口非法', { ...smtp, SMTP_PORT: '99999' }, 'SMTP_PORT'],
    ['SMTP 缺少 APP_URL', smtp, 'APP_URL'],
    ['GitHub 缺少 ID', { GITHUB_CLIENT_SECRET: 'very-secret' }, 'GITHUB_CLIENT_ID'],
    ['OAuth 不完整', { OAUTH_CLIENT_SECRET: 'very-secret' }, 'OAUTH_TOKEN_URL'],
    ['OAuth 占用 github', { ...oauth, OAUTH_PROVIDER_ID: 'github' }, 'OAUTH_PROVIDER_ID'],
    ['OAuth 地址非法', { ...oauth, OAUTH_TOKEN_URL: 'ftp://x' }, 'OAUTH_TOKEN_URL'],
    ['密钥过短', { AUTH_SECRET: 'very-secret' }, 'AUTH_SECRET'],
    ['管理员邮箱非法', { ADMIN_EMAIL: 'x' }, 'ADMIN_EMAIL'],
    ['要求验证却没有 SMTP', { AUTH_REQUIRE_EMAIL_VERIFICATION: 'true' }, 'SMTP'],
    ['代理请求头非法', { TRUSTED_IP_HEADER: 'a b' }, 'TRUSTED_IP_HEADER']
  ])('%s时报错且不泄露密钥', (_, env, message) => {
    expect(() => loadConfig(env)).toThrow(message)
    expect(() => loadConfig(env)).not.toThrow('very-secret')
  })

  it('S3_ENDPOINT 不是 http(s) 地址时报错', () => {
    const run = () => loadConfig({ ...s3, S3_ENDPOINT: 'ftp://example.com' })
    expect(run).toThrow('S3_ENDPOINT')
    expect(run).not.toThrow('very-secret')
  })

  it('S3_FORCE_PATH_STYLE 只接受 true 或 false', () => {
    expect(() => loadConfig({ ...s3, S3_FORCE_PATH_STYLE: 'yes' })).toThrow('S3_FORCE_PATH_STYLE')
    expect(loadConfig({ ...s3, S3_FORCE_PATH_STYLE: 'true' }).storage).toMatchObject({ kind: 's3', forcePathStyle: true })
    expect(loadConfig(s3).storage).toMatchObject({ kind: 's3', forcePathStyle: false })
  })

  it('自定义 DATA_DIR 同时作用于 PGlite 和本地存储', () => {
    const root = join(process.cwd(), 'custom-data')
    const config = loadConfig({ DATA_DIR: root })
    expect(config.database).toEqual({ kind: 'pglite', dataDir: join(root, 'pglite') })
    expect(config.storage).toEqual({ kind: 'local', rootDir: join(root, 'uploads') })
  })

  it('Clarity 项目 ID 可以留空，格式不正确时报错', () => {
    expect(() => loadConfig({ NUXT_PUBLIC_CLARITY_PROJECT_ID: '' })).not.toThrow()
    expect(() => loadConfig({ NUXT_PUBLIC_CLARITY_PROJECT_ID: 'abc123def4' })).not.toThrow()
    expect(() => loadConfig({ NUXT_PUBLIC_CLARITY_PROJECT_ID: '"><script>' })).toThrow('NUXT_PUBLIC_CLARITY_PROJECT_ID')
  })

  it('DEPLOY_TARGET 拼写错误时报错', () => {
    expect(() => loadConfig({ DEPLOY_TARGET: 'edge-one' })).toThrow('DEPLOY_TARGET')
  })
})
