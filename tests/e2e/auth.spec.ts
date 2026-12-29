import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, request as playwrightRequest, test, type APIRequestContext } from '@playwright/test'
import { extractLinks, startServer, startTestSmtpServer, type ServerHandle } from './server-helper'

let dataDir: string
let smtp: Awaited<ReturnType<typeof startTestSmtpServer>>
let server: ServerHandle

const PASSWORD = 'correct horse battery'

test.beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'hershucv-auth-'))
  smtp = await startTestSmtpServer()
  server = await startServer(dataDir, {
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: String(smtp.port),
    SMTP_FROM: 'noreply@hershucv.test',
    ADMIN_EMAIL: 'admin@hershucv.test'
  })
})

test.afterEach(async () => {
  await server?.stop()
  await smtp?.close()
  await rm(dataDir, { recursive: true, force: true, maxRetries: 5 })
})

/** 浏览器会带 Origin；Playwright 的 API 请求需要手动补上，否则 Better Auth 按跨站请求拒绝。 */
function newClient() {
  return playwrightRequest.newContext({ baseURL: server.baseURL, extraHTTPHeaders: { Origin: server.baseURL } })
}

/** 确认页上的按钮调用的接口。 */
const confirm = (context: APIRequestContext, link: string) =>
  context.get('/api/auth/verify-email', { params: { token: new URL(link).searchParams.get('verify')! } })

async function verifyMail(email: string) {
  const mail = await smtp.waitForMail(item => item.to.includes(email))
  expect(mail.subject).toContain('验证')
  const link = extractLinks(mail).find(url => url.includes('/login?verify='))!
  expect(link).toBeTruthy()
  return link
}

test('邮箱注册需要验证，验证后可登录并访问云端接口', async () => {
  const context = await newClient()
  const email = 'alice@hershucv.test'

  const signUp = await context.post('/api/auth/sign-up/email', { data: { email, password: PASSWORD, name: '爱丽丝' } })
  expect(signUp.status()).toBe(200)

  // 未验证不能登录
  const early = await context.post('/api/auth/sign-in/email', { data: { email, password: PASSWORD } })
  expect(early.status()).toBe(403)

  const link = await verifyMail(email)
  // 邮箱的安全扫描会自动打开链接，仅打开不能完成验证
  const scanner = await newClient()
  expect((await scanner.get(link)).status()).toBe(200)
  expect((await context.post('/api/auth/sign-in/email', { data: { email, password: PASSWORD } })).status()).toBe(403)
  await scanner.dispose()
  expect((await confirm(context, link)).status()).toBe(200)

  const signIn = await context.post('/api/auth/sign-in/email', { data: { email, password: PASSWORD } })
  expect(signIn.status()).toBe(200)
  const payload = await signIn.json()
  expect(payload.user.emailVerified).toBe(true)
  expect(payload.user.role).toBe('user')

  const me = await context.get('/api/auth/get-session')
  expect((await me.json()).user.email).toBe(email)

  const list = await context.get('/api/resumes')
  expect(list.status()).toBe(200)
  expect((await list.json()).items).toEqual([])

  await context.dispose()
})

test('未登录访问简历接口返回 401', async () => {
  const anonymous = await newClient()
  for (const [method, path] of [
    ['GET', '/api/resumes'],
    ['POST', '/api/resumes'],
    ['GET', '/api/resumes/00000000-0000-4000-8000-000000000000'],
    ['PUT', '/api/resumes/00000000-0000-4000-8000-000000000000'],
    ['DELETE', '/api/resumes/00000000-0000-4000-8000-000000000000'],
    ['POST', '/api/assets']
  ] as const) {
    const response = await anonymous.fetch(path, { method, ...(method === 'POST' || method === 'PUT' ? { data: {} } : {}) })
    expect(response.status(), `${method} ${path}`).toBe(401)
  }
  await anonymous.dispose()
})

test('重置密码邮件可以修改密码', async () => {
  const email = 'reset@hershucv.test'
  const context = await newClient()
  await context.post('/api/auth/sign-up/email', { data: { email, password: PASSWORD, name: '重置' } })
  await confirm(context, await verifyMail(email))

  const requestReset = await context.post('/api/auth/request-password-reset', { data: { email, redirectTo: `${server.baseURL}/reset-password` } })
  expect(requestReset.status()).toBe(200)
  const mail = await smtp.waitForMail(item => item.to.includes(email) && item.subject.includes('重置'))
  const link = extractLinks(mail).find(url => url.includes('/api/auth/reset-password/'))!
  expect(link).toBeTruthy()
  // 邮件里的链接先经过接口校验，再跳回站内重置页面并带上 token
  const redirected = await context.get(link, { maxRedirects: 0 })
  expect(redirected.status()).toBe(302)
  const target = new URL(redirected.headers().location!, server.baseURL)
  expect(target.pathname).toBe('/reset-password')
  const token = target.searchParams.get('token')!
  expect(token).toBeTruthy()

  const newPassword = 'another correct secret'
  const reset = await context.post('/api/auth/reset-password', { data: { token, newPassword } })
  expect(reset.status()).toBe(200)

  const oldLogin = await context.post('/api/auth/sign-in/email', { data: { email, password: PASSWORD } })
  expect(oldLogin.status()).toBe(401)
  const newLogin = await context.post('/api/auth/sign-in/email', { data: { email, password: newPassword } })
  expect(newLogin.status()).toBe(200)
  await context.dispose()
})

test('管理员邮箱自动获得 admin 角色，普通用户不是管理员', async () => {
  const context = await newClient()
  const email = 'admin@hershucv.test'
  await context.post('/api/auth/sign-up/email', { data: { email, password: PASSWORD, name: '管理员' } })
  await confirm(context, await verifyMail(email))
  const signIn = await context.post('/api/auth/sign-in/email', { data: { email, password: PASSWORD } })
  expect((await signIn.json()).user.role).toBe('admin')
  await context.dispose()
})
