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

  it('EdgeOne 部署必须同时配置两种外部服务', () => {
    expect(() => loadConfig({ DEPLOY_TARGET: 'edgeone' })).toThrow('DATABASE_URL、S3_*')
    expect(() => loadConfig({ DEPLOY_TARGET: 'edgeone', DATABASE_URL })).toThrow('S3_*')
    expect(() => loadConfig({ DEPLOY_TARGET: 'edgeone', ...s3 })).toThrow('DATABASE_URL')
    expect(loadConfig({ DEPLOY_TARGET: 'edgeone', DATABASE_URL, ...s3 }).serverless).toBe(true)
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

  it('DEPLOY_TARGET 拼写错误时报错', () => {
    expect(() => loadConfig({ DEPLOY_TARGET: 'edge-one' })).toThrow('DEPLOY_TARGET')
  })
})
