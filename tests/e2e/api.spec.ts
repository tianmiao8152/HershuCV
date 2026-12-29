import { mkdtemp, rm } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, request as playwrightRequest, test, type APIRequestContext } from '@playwright/test'
import { eq } from 'drizzle-orm'
import { PNG } from 'pngjs'
import { openDatabase } from '../../server/database/client'
import { user as userTable } from '../../server/database/schema'
import { createEmptyDocument } from '../../shared/utils/resume'
import { startServer, type ServerHandle } from './server-helper'

const PASSWORD = 'correct horse battery'
const ADMIN = 'admin@hershucv.test'
let dataDir: string
let server: ServerHandle | undefined

test.beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'hershucv-api-'))
})
test.afterEach(async () => {
  await server?.stop()
  server = undefined
  await rm(dataDir, { recursive: true, force: true, maxRetries: 5 })
})

const client = () => playwrightRequest.newContext({ baseURL: server!.baseURL, extraHTTPHeaders: { Origin: server!.baseURL } })

/** 未配置 SMTP 时默认不要求验证邮箱，注册后直接登录。 */
async function signUp(name: string) {
  const context = await client()
  const response = await context.post('/api/auth/sign-up/email', { data: { email: `${name}@hershucv.test`, password: PASSWORD, name } })
  expect(response.status(), await response.text()).toBe(200)
  return context
}

const sessionOf = async (context: APIRequestContext) => (await context.get('/api/auth/get-session')).json()

function avatar() {
  const image = new PNG({ width: 4, height: 4 })
  image.data.fill(200)
  return PNG.sync.write(image)
}

const upload = (context: APIRequestContext, buffer: Buffer) =>
  context.post('/api/assets', { data: { data: buffer.toString('base64') } })

test('双账号：不能读取、修改、复制、分享或删除他人的简历和文件', async () => {
  server = await startServer(dataDir)
  const alice = await signUp('alice')
  const bob = await signUp('bob')

  const created = await alice.post('/api/resumes', { data: { title: '私有简历' } })
  expect(created.status()).toBe(201)
  const { resume } = await created.json()
  const uploaded = await upload(alice, avatar())
  expect(uploaded.status()).toBe(201)
  const { asset } = await uploaded.json()

  const url = `/api/resumes/${resume.id}`
  const attempts = {
    读取: await bob.get(url),
    修改: await bob.put(url, { data: { title: '被改', revision: 1 } }),
    分享: await bob.put(`${url}/share`, { data: {} }),
    取消分享: await bob.delete(`${url}/share`),
    复制: await bob.post('/api/resumes', { data: { copyResumeId: resume.id } }),
    删除: await bob.delete(url),
    读取文件: await bob.get(asset.url),
    删除文件: await bob.delete(asset.url)
  }
  for (const [name, response] of Object.entries(attempts)) {
    expect(response.status(), name).toBe(404)
    expect(await response.text(), name).not.toContain('私有简历')
  }
  expect((await (await bob.get('/api/resumes')).json()).items).toEqual([])
  const exported = await (await bob.get('/api/me/export')).json()
  expect([exported.resumes, exported.files]).toEqual([[], []])

  // 所有者的数据没有受影响
  expect((await (await alice.get(url)).json()).resume).toMatchObject({ title: '私有简历', revision: 1 })
  const file = await alice.get(asset.url)
  expect(file.status()).toBe(200)
  expect(file.headers()['content-type']).toBe('image/png')

  // 注销后简历和文件一并删除，会话失效
  expect((await alice.post('/api/auth/delete-user', { data: { password: PASSWORD } })).status()).toBe(200)
  expect((await alice.get(url)).status()).toBe(401)
})

test('简历保存：结构校验、版本冲突不覆盖、复制与删除', async () => {
  server = await startServer(dataDir)
  const alice = await signUp('alice')
  const { resume } = await (await alice.post('/api/resumes', { data: { title: 'A' } })).json()
  const url = `/api/resumes/${resume.id}`

  const invalid = await alice.put(url, { data: { revision: 1, document: { ...resume.document, extra: 1 } } })
  expect(invalid.status()).toBe(400)
  expect((await alice.put(url, { data: { title: 'B', revision: 1 } })).status()).toBe(200)

  const stale = await alice.put(url, { data: { title: 'C', revision: 1 } })
  expect(stale.status()).toBe(409)
  expect((await stale.json()).data.current).toMatchObject({ title: 'B', revision: 2 })

  // 同一版本并发保存，只有一个成功
  const race = await Promise.all(['X', 'Y', 'Z'].map(title => alice.put(url, { data: { title, revision: 2 } })))
  expect(race.map(response => response.status()).sort()).toEqual([200, 409, 409])

  const copy = await (await alice.post('/api/resumes', { data: { copyResumeId: resume.id } })).json()
  expect(copy.resume.title).toMatch(/副本$/)
  expect((await alice.delete(url)).status()).toBe(204)
  expect((await alice.get(url)).status()).toBe(404)
  expect((await alice.get('/api/resumes/not-a-uuid')).status()).toBe(404)
})

test('分享接口不返回隐藏内容，关闭后失效', async () => {
  server = await startServer(dataDir)
  const alice = await signUp('alice')
  const bob = await signUp('bob')
  const anonymous = await client()
  const { asset } = await (await upload(alice, avatar())).json()
  const { asset: other } = await (await upload(alice, avatar())).json()

  const document = createEmptyDocument()
  for (const module of document.modules) {
    if (module.type === 'basic') {
      Object.assign(module.items[0]!, { name: { zh: '张三', en: 'EN-ONLY' }, phone: '13800000000', email: 'secret@hershucv.test', avatarAssetId: asset.id })
    } else if (module.type === 'work') {
      module.visible = false
      module.items[0]!.organization.zh = '隐藏公司'
    } else if (module.type === 'project') {
      module.items[0]!.visible = false
      module.items[0]!.organization.zh = '隐藏项目'
    }
  }
  const { resume } = await (await alice.post('/api/resumes', { data: { title: 'S', document } })).json()
  const settings = { locale: 'zh', hideContact: true, enabled: true }
  const { share } = await (await alice.put(`/api/resumes/${resume.id}/share`, { data: settings })).json()

  const shared = await anonymous.get(`/api/share/${share.token}`)
  expect(shared.status()).toBe(200)
  expect(shared.headers()['x-robots-tag']).toContain('noindex')
  const text = await shared.text()
  expect(text).toContain('张三')
  for (const hidden of ['EN-ONLY', '13800000000', 'secret@', '隐藏公司', '隐藏项目']) expect(text).not.toContain(hidden)

  expect((await anonymous.get(`/api/share/${share.token}/assets/${asset.id}`)).status()).toBe(200)
  expect((await anonymous.get(`/api/share/${share.token}/assets/${other.id}`)).status()).toBe(404)

  // 在自己的简历里填写他人的文件 ID，也不能通过分享读到
  const stolen = await (await bob.post('/api/resumes', { data: { document } })).json()
  const bobShare = await (await bob.put(`/api/resumes/${stolen.resume.id}/share`, { data: {} })).json()
  expect((await anonymous.get(`/api/share/${bobShare.share.token}/assets/${asset.id}`)).status()).toBe(404)

  await alice.put(`/api/resumes/${resume.id}/share`, { data: { ...settings, enabled: false } })
  expect((await anonymous.get(`/api/share/${share.token}`)).status()).toBe(404)
  expect((await anonymous.get(`/api/share/${share.token}/assets/${asset.id}`)).status()).toBe(404)
  await alice.put(`/api/resumes/${resume.id}/share`, { data: { ...settings, expiresAt: '2020-01-01T00:00:00Z' } })
  expect((await anonymous.get(`/api/share/${share.token}`)).status()).toBe(404)
})

test('上传只接受真实的图片且限制大小', async () => {
  server = await startServer(dataDir)
  const alice = await signUp('alice')
  expect((await upload(alice, Buffer.from('<svg onload="alert(1)"/>'))).status()).toBe(415)
  expect((await upload(alice, Buffer.concat([avatar().subarray(0, 40), Buffer.alloc(20)]))).status()).toBe(415)
  // 图片末尾夹带其他内容
  expect((await upload(alice, Buffer.concat([avatar(), Buffer.from('<script>1</script>')]))).status()).toBe(415)
  expect((await upload(alice, Buffer.alloc(3 * 1024 * 1024))).status()).toBe(413)
  expect((await alice.post('/api/assets', { data: { data: '不是 Base64' } })).status()).toBe(400)
})

test('未配置 APP_URL 也能注册登录；第三方登录默认关闭', async () => {
  server = await startServer(dataDir, { APP_URL: '' })
  const alice = await signUp('alice')
  expect((await sessionOf(alice)).user.email).toBe('alice@hershucv.test')
  expect(await (await alice.get('/api/auth-options')).json()).toMatchObject({ github: false, oauth: null, passwordReset: false })
  const github = await alice.post('/api/auth/sign-in/social', { data: { provider: 'github', callbackURL: '/' } })
  expect(github.status()).toBe(404)

  const crossSite = await playwrightRequest.newContext({ baseURL: server.baseURL, extraHTTPHeaders: { Origin: 'https://evil.example' } })
  const response = await crossSite.post('/api/auth/sign-in/email', { data: { email: 'alice@hershucv.test', password: PASSWORD } })
  expect(response.status()).toBe(403)
})

test('登录限流写入数据库，重启和伪造 IP 都不能绕过；禁用账号后会话失效', async () => {
  server = await startServer(dataDir)
  const alice = await signUp('alice')
  const state = await alice.storageState()
  const attempt = async (index: number) => {
    const context = await client()
    const response = await context.post('/api/auth/sign-in/email', {
      data: { email: 'alice@hershucv.test', password: 'wrong password' },
      headers: { 'x-forwarded-for': `10.0.0.${index}`, 'x-hershucv-client-ip': `10.0.0.${index}` }
    })
    await context.dispose()
    return response.status()
  }
  const statuses: number[] = []
  for (let index = 0; index < 11; index++) statuses.push(await attempt(index))
  expect(statuses).toEqual([...Array(10).fill(401), 429])
  await server.stop()

  const database = await openDatabase({ kind: 'pglite', dataDir: join(dataDir, 'pglite') })
  await database.orm.update(userTable).set({ disabled: true }).where(eq(userTable.email, 'alice@hershucv.test'))
  await database.close()

  server = await startServer(dataDir)
  expect(await attempt(12)).toBe(429)
  const resumed = await playwrightRequest.newContext({ baseURL: server.baseURL, storageState: state })
  expect((await resumed.get('/api/resumes')).status()).toBe(401)
})

test.describe('第三方登录', () => {
  let provider: Server
  let origin: string
  let profile: Record<string, unknown>

  test.beforeEach(async () => {
    provider = createServer((request, response) => {
      response.setHeader('content-type', 'application/json')
      if (request.url === '/token') response.end(JSON.stringify({ access_token: 'test-token', token_type: 'Bearer' }))
      else if (request.url === '/userinfo' && request.headers.authorization === 'Bearer test-token') response.end(JSON.stringify(profile))
      else response.writeHead(404).end('{}')
    })
    await new Promise<void>(done => provider.listen(0, '127.0.0.1', done))
    origin = `http://127.0.0.1:${(provider.address() as { port: number }).port}`
  })
  test.afterEach(async () => {
    provider.closeAllConnections()
    await new Promise(done => provider.close(done))
  })

  const oauthEnv = () => ({
    OAUTH_PROVIDER_ID: 'corp',
    OAUTH_PROVIDER_NAME: '公司账号',
    OAUTH_CLIENT_ID: 'client',
    OAUTH_CLIENT_SECRET: 'oauth-secret-value',
    OAUTH_AUTHORIZATION_URL: `${origin}/authorize`,
    OAUTH_TOKEN_URL: `${origin}/token`,
    OAUTH_USER_INFO_URL: `${origin}/userinfo`,
    GITHUB_CLIENT_ID: 'github-client',
    GITHUB_CLIENT_SECRET: 'github-secret-value'
  })

  async function oauthSignIn(context: APIRequestContext) {
    const start = await context.post('/api/auth/sign-in/social', { data: { provider: 'corp', callbackURL: '/', errorCallbackURL: '/login' } })
    expect(start.status(), await start.text()).toBe(200)
    const authorize = new URL((await start.json()).url)
    expect(authorize.origin + authorize.pathname).toBe(`${origin}/authorize`)
    const callback = new URL(authorize.searchParams.get('redirect_uri')!)
    callback.searchParams.set('code', 'code')
    callback.searchParams.set('state', authorize.searchParams.get('state')!)
    return context.get(callback.href, { maxRedirects: 0 })
  }

  test('配置后可用 GitHub 入口和通用 OAuth 完整登录', async () => {
    server = await startServer(dataDir, oauthEnv())
    const context = await client()
    const options = await (await context.get('/api/auth-options')).text()
    expect(JSON.parse(options)).toMatchObject({ github: true, oauth: { providerId: 'corp', name: '公司账号' } })
    expect(options).not.toContain('secret')

    const github = await (await context.post('/api/auth/sign-in/social', { data: { provider: 'github', callbackURL: '/' } })).json()
    const target = new URL(github.url)
    expect(target.hostname).toBe('github.com')
    expect(target.searchParams.get('client_id')).toBe('github-client')
    expect(target.searchParams.get('redirect_uri')).toBe(`${server.baseURL}/api/auth/callback/github`)

    profile = { sub: 'u1', name: '李四', email: 'li@hershucv.test', email_verified: true }
    const callback = await oauthSignIn(context)
    expect(callback.headers().location, server.logs()).toBe('/')
    expect((await sessionOf(context)).user).toMatchObject({ email: 'li@hershucv.test', role: 'user' })
    expect((await context.get('/api/resumes')).status()).toBe(200)
  })

  test('OAuth 返回未验证的管理员邮箱时不授予管理员', async () => {
    server = await startServer(dataDir, {
      ...oauthEnv(),
      ADMIN_EMAIL: ADMIN,
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: '1',
      SMTP_FROM: 'noreply@hershucv.test'
    })
    const context = await client()
    profile = { sub: 'evil', name: 'evil', email: ADMIN, email_verified: false }
    await oauthSignIn(context)
    expect((await sessionOf(context)).user).toMatchObject({ email: ADMIN, emailVerified: false, role: 'user' })
  })

  test('OAuth 不会并入邮箱相同但未经验证的已有账号', async () => {
    server = await startServer(dataDir, oauthEnv())
    await signUp('victim')
    const context = await client()
    profile = { sub: 'evil', name: 'evil', email: 'victim@hershucv.test', email_verified: false }
    await oauthSignIn(context)
    expect(await sessionOf(context)).toBeNull()
  })

  test('后台关闭注册立即生效：OAuth 不建号并回到登录页，已有账号仍可登录', async () => {
    server = await startServer(dataDir, { ...oauthEnv(), ADMIN_EMAIL: ADMIN })
    const member = await client()
    profile = { sub: 'old', name: 'old', email: 'old@hershucv.test', email_verified: true }
    await oauthSignIn(member)
    const admin = await signUp('admin')
    const settings = await admin.put('/api/admin/settings', { data: { allowRegistration: false, announcement: '' } })
    expect(settings.status(), await settings.text()).toBe(200)

    const again = await client()
    await oauthSignIn(again)
    expect((await sessionOf(again)).user.email).toBe('old@hershucv.test')

    const context = await client()
    profile = { sub: 'new', name: 'new', email: 'new@hershucv.test', email_verified: true }
    const callback = await oauthSignIn(context)
    expect(callback.status(), await callback.text()).toBe(302)
    expect(callback.headers().location).toMatch(/\/login\?error=/)
    expect(await sessionOf(context)).toBeNull()
    expect((await (await admin.get('/api/admin/users?q=new@')).json()).total).toBe(0)
  })

  test('关闭注册后，邮箱和 OAuth 都不能创建新账号', async () => {
    server = await startServer(dataDir, { ...oauthEnv(), AUTH_ALLOW_REGISTRATION: 'false' })
    const context = await client()
    const response = await context.post('/api/auth/sign-up/email', { data: { email: 'new@hershucv.test', password: PASSWORD, name: 'n' } })
    expect(response.status()).toBeGreaterThanOrEqual(400)
    profile = { sub: 'new', name: 'new', email: 'new@hershucv.test', email_verified: true }
    await oauthSignIn(context)
    expect(await sessionOf(context)).toBeNull()
  })
})
