import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page, type Request } from '@playwright/test'
import { extractLinks, startServer, startTestSmtpServer, type ServerHandle } from './server-helper'

const EMAIL = 'pages@hershucv.test'
let dataDir: string
let server: ServerHandle
let smtp: Awaited<ReturnType<typeof startTestSmtpServer>>

test.beforeAll(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'hershucv-account-'))
  smtp = await startTestSmtpServer()
  server = await startServer(dataDir, { SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtp.port), SMTP_FROM: 'noreply@hershucv.test' })
})
test.afterAll(async () => {
  await server?.stop()
  await smtp?.close()
  await rm(dataDir, { recursive: true, force: true, maxRetries: 5 })
})

async function signIn(page: Page, password: string) {
  await page.getByLabel('邮箱').fill(EMAIL)
  await page.getByLabel('密码').fill(password)
  await page.getByRole('button', { name: '登录', exact: true }).last().click()
}

/** 重复密码不一致时提示错误并且不发送请求，改正后提示消失。 */
async function checkConfirm(page: Page, options: { label: string, button: string, password: string, api: string }) {
  const requests: string[] = []
  const record = (request: Request) => { if (request.url().includes(options.api)) requests.push(request.url()) }
  page.on('request', record)
  const first = page.getByLabel(options.label, { exact: true })
  const repeat = page.getByLabel(`重复${options.label}`, { exact: true })
  const submit = page.getByRole('button', { name: options.button, exact: true })
  const message = page.getByText('两次输入的密码不一致')
  await expect(repeat).toHaveAttribute('autocomplete', 'new-password')
  await expect(repeat).toHaveAttribute('type', 'password')

  await first.fill(options.password)
  await submit.click() // 没有填写
  expect(await repeat.evaluate((input: HTMLInputElement) => input.validity.valueMissing)).toBe(true)
  await repeat.fill('something else')
  await expect(message).toHaveCount(0) // 输入过程中不提示
  await repeat.press('Enter')
  await expect(message).toBeVisible()
  await expect(repeat).toBeFocused()
  await expect(repeat).toHaveAttribute('aria-invalid', 'true')
  await expect(repeat).toHaveAccessibleDescription('两次输入的密码不一致')
  await submit.click()
  await expect(message).toBeVisible()
  expect(requests).toEqual([])

  await repeat.fill(options.password)
  await expect(message).toHaveCount(0)
  await first.fill(`${options.password}2`) // 之后改动第一个输入框也会提示
  await expect(message).toBeVisible()
  await first.fill(options.password)
  await expect(message).toHaveCount(0)
  page.off('request', record)
}

const linkIn = async (part: string) => {
  const mail = await smtp.waitForMail(item => extractLinks(item).some(url => url.includes(part)))
  return extractLinks(mail).find(url => url.includes(part))!
}

test('隐私政策可从页脚打开；页面和接口带有安全响应头，分享页保留更严格的来源策略', async ({ page }) => {
  const response = await page.goto(server.baseURL)
  await page.getByRole('link', { name: '隐私政策' }).click()
  await expect(page.getByRole('heading', { name: '隐私政策' })).toBeVisible()
  for (const headers of [response!.headers(), (await page.request.get(`${server.baseURL}/api/health`)).headers()]) {
    expect(headers).toMatchObject({ 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY' })
    expect(headers['content-security-policy']).toContain('frame-ancestors \'none\'')
  }
  const share = (await page.request.get(`${server.baseURL}/s/missing`)).headers()
  expect(share).toMatchObject({ 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex, nofollow', 'x-frame-options': 'DENY' })
})

test('账号页面：注册验证、重发邮件、找回密码、改昵称和密码、导出、注销', async ({ page }) => {
  // 注册后须验证邮箱
  await page.goto(`${server.baseURL}/login`)
  await expect(page.getByLabel('重复密码')).toHaveCount(0) // 登录时不需要
  await page.getByRole('button', { name: '注册账号' }).click()
  await page.getByLabel('昵称').fill('页面用户')
  await page.getByLabel('邮箱').fill(EMAIL)
  await checkConfirm(page, { label: '密码', button: '注册', password: 'first password', api: 'sign-up' })
  await page.getByRole('button', { name: '注册', exact: true }).click()
  await expect(page.getByText('验证邮件已发送到')).toBeVisible()
  const verify = await linkIn('#verify=')
  await signIn(page, 'first password')
  await page.getByRole('button', { name: '重新发送验证邮件' }).click()
  await expect(page.getByText('验证邮件已重新发送')).toBeVisible()
  await page.goto(verify)
  await page.getByRole('button', { name: '完成验证' }).click()
  await expect(page).toHaveURL(`${server.baseURL}/resumes`)
  await expect(page.getByText('注册成功，已自动登录').first()).toBeVisible()
  await expect(page.getByRole('region', { name: '账号中的简历' })).toBeVisible()

  // 再次打开同一链接，或打开无效链接
  await page.context().clearCookies()
  await page.goto(verify)
  await page.getByRole('button', { name: '完成验证' }).click()
  await expect(page.getByText('邮箱已验证，请登录')).toBeVisible()
  await page.goto(`${server.baseURL}/login#verify=wrong`)
  await page.getByRole('button', { name: '完成验证' }).click()
  await expect(page.getByText('链接无效或已过期')).toBeVisible()

  // 找回密码
  await page.context().clearCookies()
  await page.goto(`${server.baseURL}/login`)
  await page.getByRole('button', { name: '忘记密码' }).click()
  await page.getByLabel('邮箱').fill(EMAIL)
  await page.getByRole('button', { name: '发送重置邮件' }).click()
  await expect(page.getByText('重置密码的邮件会在几分钟内送达')).toBeVisible()
  await page.goto(await linkIn('#reset='))
  await expect(page.getByRole('heading', { name: '设置新密码' })).toBeVisible()
  await checkConfirm(page, { label: '新密码', button: '保存新密码', password: 'second password', api: 'reset-password' })
  await page.getByRole('button', { name: '保存新密码' }).click()
  await expect(page.getByText('密码已修改，请用新密码登录')).toBeVisible()
  await signIn(page, 'second password')
  await expect(page).toHaveURL(`${server.baseURL}/resumes`)

  // 账号设置
  await page.goto(`${server.baseURL}/settings`)
  await page.getByLabel('昵称').fill('新昵称')
  await page.getByRole('button', { name: '保存昵称' }).click()
  await expect(page.getByText('昵称已保存').first()).toBeVisible()
  await page.getByLabel('当前密码').fill('second password')
  await checkConfirm(page, { label: '新密码', button: '修改密码', password: 'third password', api: 'change-password' })
  await page.getByRole('button', { name: '修改密码' }).click()
  await expect(page.getByText('密码已修改，其他设备需要重新登录').first()).toBeVisible()
  await expect(page.getByLabel('重复新密码')).toHaveValue('')
  await expect(page.getByText('两次输入的密码不一致')).toHaveCount(0)

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '下载数据' }).click()
  const exported = await readFile(await (await download).path(), 'utf8')
  expect(exported).toContain(EMAIL)
  expect(exported).toContain('新昵称')

  await page.getByRole('button', { name: '注销账号' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('输入“注销”以确认').fill('注销')
  await dialog.getByLabel('密码').fill('third password')
  await dialog.getByRole('button', { name: '永久注销' }).click()
  await expect(page).toHaveURL(`${server.baseURL}/`)
  expect((await page.request.get(`${server.baseURL}/api/resumes`)).status()).toBe(401)
  await page.goto(`${server.baseURL}/login`)
  await signIn(page, 'third password')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page).toHaveURL(/\/login/)
})
