import { mkdtemp, rm } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, request as playwrightRequest, test, type APIRequestContext } from '@playwright/test'
import { startServer, type ServerHandle } from './server-helper'

const PASSWORD = 'correct horse battery'
const ADMIN = 'Admin@Hershucv.test'
/** 覆盖测试辅助函数的设置，等同于没有配置 */
const DEFAULT = { AUTH_ALLOW_REGISTRATION: '' }
let dataDir: string
let server: ServerHandle

test.beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'hershucv-registration-'))
})
test.afterEach(async () => {
  await server?.stop()
  await rm(dataDir, { recursive: true, force: true, maxRetries: 5 })
})

const client = () => playwrightRequest.newContext({ baseURL: server.baseURL, extraHTTPHeaders: { Origin: server.baseURL } })
const signUp = (context: APIRequestContext, email: string) =>
  context.post('/api/auth/sign-up/email', { data: { email, password: PASSWORD, name: 'n' } })
const signIn = (context: APIRequestContext, email: string) =>
  context.post('/api/auth/sign-in/email', { data: { email, password: PASSWORD } })
const sessionOf = async (context: APIRequestContext) => (await context.get('/api/auth/get-session')).json()
const optionsOf = async (context: APIRequestContext) => (await context.get('/api/auth-options')).json()

test('默认只有管理员邮箱可以注册；管理员在后台开启后其他人才能注册', async () => {
  server = await startServer(dataDir, { ...DEFAULT, ADMIN_EMAIL: ` ${ADMIN} ` })
  const visitor = await client()
  expect(await optionsOf(visitor)).toMatchObject({ registration: false, adminRegistration: true })
  for (const email of ['user@hershucv.test', 'admin@hershucv.test.evil.test', 'xadmin@hershucv.test']) {
    const denied = await signUp(visitor, email)
    expect(denied.status(), email).toBe(403)
    expect((await denied.json()).code).toBe('REGISTRATION_CLOSED')
  }

  const admin = await client()
  expect((await signUp(admin, 'ADMIN@hershucv.TEST')).status()).toBe(200)
  expect((await sessionOf(admin)).user).toMatchObject({ email: 'admin@hershucv.test', role: 'admin' })
  expect(await optionsOf(visitor)).toMatchObject({ registration: false, adminRegistration: false })
  expect((await signIn(await client(), 'admin@hershucv.test')).status()).toBe(200)

  expect(await (await admin.get('/api/admin/settings')).json()).toMatchObject({ settings: { allowRegistration: false }, registrationLocked: false })
  const opened = await admin.put('/api/admin/settings', { data: { allowRegistration: true, announcement: '' } })
  expect(opened.status()).toBe(200)
  const user = await client()
  expect((await signUp(user, 'user@hershucv.test')).status()).toBe(200)
  expect((await sessionOf(user)).user.role).toBe('user')

  // 再次关闭后，已注册和未注册的邮箱得到相同响应，已有账号仍可登录
  await admin.put('/api/admin/settings', { data: { allowRegistration: false, announcement: '' } })
  const existing = await signUp(visitor, 'user@hershucv.test')
  const unknown = await signUp(visitor, 'unknown@hershucv.test')
  expect([existing.status(), await existing.text()]).toEqual([unknown.status(), await unknown.text()])
  expect((await signIn(await client(), 'user@hershucv.test')).status()).toBe(200)
})

test('没有设置管理员邮箱时谁都不能注册，并在启动日志中提示', async () => {
  server = await startServer(dataDir, DEFAULT)
  const context = await client()
  expect(await optionsOf(context)).toMatchObject({ registration: false, adminRegistration: false })
  expect((await signUp(context, 'user@hershucv.test')).status()).toBe(403)
  expect((await signUp(context, '')).status()).toBeGreaterThanOrEqual(400)
  expect((await context.post('/api/auth/sign-up/email', { data: { password: PASSWORD, name: 'n' } })).status()).toBeGreaterThanOrEqual(400)
  expect(server.logs()).toContain('未设置 ADMIN_EMAIL')
})

test('AUTH_ALLOW_REGISTRATION=true 时开放；=false 时后台不能开启，管理员邮箱仍可注册', async () => {
  server = await startServer(dataDir, { AUTH_ALLOW_REGISTRATION: 'true' })
  expect((await signUp(await client(), 'user@hershucv.test')).status()).toBe(200)
  await server.stop()

  server = await startServer(dataDir, { AUTH_ALLOW_REGISTRATION: 'false', ADMIN_EMAIL: ADMIN })
  const admin = await client()
  expect((await signUp(admin, 'admin@hershucv.test')).status()).toBe(200)
  await admin.put('/api/admin/settings', { data: { allowRegistration: true, announcement: '' } })
  expect(await (await admin.get('/api/admin/settings')).json()).toMatchObject({ settings: { allowRegistration: false }, registrationLocked: true })
  expect((await signUp(await client(), 'late@hershucv.test')).status()).toBe(403)
  expect((await signIn(await client(), 'user@hershucv.test')).status()).toBe(200)
})

test('登录页：关闭注册时只提供管理员注册入口', async ({ page }) => {
  server = await startServer(dataDir, { ...DEFAULT, ADMIN_EMAIL: ADMIN })
  await page.goto(`${server.baseURL}/login`, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: '注册管理员账号' }).click()
  await expect(page.getByText('只有站点配置的管理员邮箱可以注册')).toBeVisible()
  await page.getByLabel('邮箱').fill('user@hershucv.test')
  await page.getByLabel('密码', { exact: true }).fill(PASSWORD)
  await page.getByLabel('重复密码').fill(PASSWORD)
  await page.getByRole('button', { name: '注册', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('本站暂未开放注册')
  await page.getByLabel('邮箱').fill('ADMIN@hershucv.test')
  await page.getByRole('button', { name: '注册', exact: true }).click()
  await expect(page).toHaveURL(/\/resumes$/)
})

test.describe('第三方登录', () => {
  let provider: Server
  let origin: string
  let profile: Record<string, unknown>

  test.beforeEach(async () => {
    provider = createServer((request, response) => {
      response.setHeader('content-type', 'application/json')
      if (request.url === '/token') response.end(JSON.stringify({ access_token: 'test-token', token_type: 'Bearer' }))
      else response.end(JSON.stringify(profile))
    })
    await new Promise<void>(done => provider.listen(0, '127.0.0.1', done))
    origin = `http://127.0.0.1:${(provider.address() as { port: number }).port}`
  })
  test.afterEach(async () => {
    provider.closeAllConnections()
    await new Promise(done => provider.close(done))
  })

  async function oauthSignIn(context: APIRequestContext) {
    const start = await context.post('/api/auth/sign-in/social', { data: { provider: 'corp', callbackURL: '/', errorCallbackURL: '/login' } })
    const authorize = new URL((await start.json()).url)
    const callback = new URL(authorize.searchParams.get('redirect_uri')!)
    callback.searchParams.set('code', 'code')
    callback.searchParams.set('state', authorize.searchParams.get('state')!)
    return context.get(callback.href, { maxRedirects: 0 })
  }

  test('不能绕过注册限制，也不能用未验证的邮箱冒充管理员', async () => {
    server = await startServer(dataDir, {
      ...DEFAULT,
      ADMIN_EMAIL: ADMIN,
      OAUTH_PROVIDER_ID: 'corp',
      OAUTH_CLIENT_ID: 'client',
      OAUTH_CLIENT_SECRET: 'oauth-secret-value',
      OAUTH_AUTHORIZATION_URL: `${origin}/authorize`,
      OAUTH_TOKEN_URL: `${origin}/token`,
      OAUTH_USER_INFO_URL: `${origin}/userinfo`
    })
    for (const denied of [
      { sub: 'user', name: 'user', email: 'user@hershucv.test', email_verified: true },
      { sub: 'evil', name: 'evil', email: 'admin@hershucv.test', email_verified: false }
    ]) {
      profile = denied
      const context = await client()
      const callback = await oauthSignIn(context)
      expect(callback.headers().location).toMatch(/\/login\?error=/)
      expect(await sessionOf(context)).toBeNull()
    }
    expect(await optionsOf(await client())).toMatchObject({ adminRegistration: true })

    profile = { sub: 'owner', name: 'owner', email: 'admin@hershucv.test', email_verified: true }
    const admin = await client()
    await oauthSignIn(admin)
    expect((await sessionOf(admin)).user).toMatchObject({ email: 'admin@hershucv.test', role: 'admin' })
  })
})
