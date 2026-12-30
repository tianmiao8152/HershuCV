import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, test } from '@playwright/test'

const entry = resolve('.output/server/index.mjs')
let dataDir: string
let child: ChildProcess | undefined
let logs = ''

async function freePort() {
  return new Promise<number>((done, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number }
      server.close(() => done(port))
    })
  })
}

function start(env: Record<string, string>, port: number) {
  const base = { ...process.env }
  // 避免开发机上的同名变量影响测试
  for (const key of Object.keys(base)) if (/^(S3_|DATABASE_URL|DEPLOY_TARGET|DATA_DIR|SMTP_|AUTH_|GITHUB_CLIENT_|OAUTH_|ADMIN_EMAIL|APP_URL|TRUSTED_IP_HEADER|NUXT_PUBLIC_)/.test(key)) delete base[key]
  logs = ''
  child = spawn(process.execPath, [entry], {
    env: { ...base, DATA_DIR: dataDir, PORT: String(port), HOST: '127.0.0.1', ...env },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  child.stdout!.on('data', chunk => logs += chunk)
  child.stderr!.on('data', chunk => logs += chunk)
  return child
}

async function stop() {
  if (!child || child.exitCode !== null || child.signalCode !== null) return
  const closed = new Promise(done => child!.once('close', done))
  child.kill()
  await closed
}

test.beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'hershucv-e2e-'))
})
test.afterEach(async () => {
  await stop()
  await rm(dataDir, { recursive: true, force: true, maxRetries: 5 })
})

test('零配置启动，重启后可再次打开同一数据目录', async ({ request }) => {
  for (let round = 0; round < 2; round++) {
    const port = await freePort()
    start({}, port)
    await expect(async () => {
      const response = await request.get(`http://127.0.0.1:${port}/api/health`)
      expect(await response.json()).toEqual({ status: 'ok', database: 'pglite', storage: 'local' })
    }).toPass({ timeout: 30_000 })
    expect(logs).toContain('数据库=pglite 文件存储=local')
    await stop()
  }
})

for (const [name, env, message] of [
  ['S3 配置不完整', { S3_BUCKET: 'only-bucket' }, 'S3 配置不完整'],
  ['数据库连接失败', { DATABASE_URL: 'postgres://user:leak-me@127.0.0.1:1/db' }, '数据库初始化失败']
] as const) {
  test(`${name}时以非零状态退出，不回退也不泄露密码`, async () => {
    const process = start({ ...env }, await freePort())
    const code = await new Promise(done => process.once('close', done))
    expect(code).toBe(1)
    expect(logs).toContain(message)
    expect(logs).not.toContain('leak-me')
    expect(logs).not.toContain('文件存储=')
  })
}
