import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { expectSamePages, pagesOfPreview } from '../e2e/pages-helper'

// SMOKE_PHASE：seed 写入数据；verify 在重新部署后核对；cleanup 注销测试账号
const { SMOKE_PHASE: phase, SMOKE_EMAIL: email = '', SMOKE_PASSWORD: password = '' } = process.env
const STATE = '.data/online-state.json'

const problems: string[] = []
test.beforeEach(({ page }) => {
  problems.length = 0
  page.on('pageerror', error => problems.push(error.message))
})
test.afterEach(() => {
  expect(problems).toEqual([])
})

/** 等脚本加载完再操作，否则点击不会生效。 */
const open = (page: Page, path: string) => page.goto(path, { waitUntil: 'networkidle' })

async function login(page: Page) {
  await open(page, '/login')
  await page.getByLabel('邮箱').fill(email)
  await page.getByLabel('密码').fill(password)
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await expect(page).toHaveURL(/\/resumes$/)
}

async function snapshot(page: Page, id: string, link: string) {
  const response = await page.request.get(`/api/resumes/${id}`)
  expect(response.status()).toBe(200)
  const { resume } = await response.json()
  const basic = resume.document.modules.find((module: { type: string }) => module.type === 'basic').items[0]
  const avatar = await page.request.get(`/api/assets/${basic.avatarAssetId}`)
  expect(avatar.status()).toBe(200)
  const share = await page.request.get(link.replace('/s/', '/api/share/'))
  expect(share.status()).toBe(200)
  return { resume, avatar: createHash('sha256').update(await avatar.body()).digest('hex'), share: await share.json() }
}

test('免登录：首页、模板、编辑和预览', async ({ page }) => {
  test.skip(phase !== 'seed')
  expect((await page.goto('/templates'))!.status()).toBe(200)
  expect((await open(page, '/'))!.status()).toBe(200)
  await page.getByRole('button', { name: '新建空白简历' }).click()
  await expect(page).toHaveURL(/\/editor\/local_/)
  await page.getByLabel('姓名').fill('试用者')
  await expect(page.getByTestId('save-status')).toContainText('已保存到本机')
  expect((await pagesOfPreview(page)).join('')).toContain('试用者')
  expect((await page.request.get('/api/resumes')).status()).toBe(401)
})

test('登录后编辑、上传头像、分享、打印', async ({ page, browser }) => {
  test.skip(phase !== 'seed')
  await open(page, '/')
  await page.getByRole('button', { name: '新建空白简历' }).click()
  await expect(page.getByTestId('save-status')).toContainText('已保存到本机')
  await login(page)
  await page.getByRole('button', { name: '导入', exact: true }).click()
  await page.getByRole('region', { name: '账号中的简历' }).getByRole('link', { name: '未命名简历' }).click()
  await expect(page).toHaveURL(/\/editor\/[0-9a-f-]{36}$/)
  const id = page.url().split('/').pop()!

  await page.getByLabel('姓名').fill('李四🌟')
  await page.getByLabel('电话').fill('13900002222')
  await page.getByRole('button', { name: '上传头像' }).click()
  const image = new PNG({ width: 400, height: 300 })
  image.data.fill(180)
  await page.getByTestId('avatar-file').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG.sync.write(image) })
  await page.getByRole('button', { name: '保存头像' }).click()
  await expect(page.getByAltText('头像')).toBeVisible()
  await expect(page.getByTestId('save-status')).toContainText('已保存')
  await page.reload()
  await expect(page.getByLabel('姓名')).toHaveValue('李四🌟')
  await expect(page.getByTestId('resume-page').locator('.rz-avatar')).toBeVisible()

  await page.getByRole('button', { name: '分享' }).click()
  await page.getByRole('switch', { name: '开启分享' }).click()
  await page.getByRole('button', { name: '保存分享设置' }).click()
  const link = await page.getByLabel('分享链接').inputValue()
  expect(new URL(link).origin).toBe(new URL(process.env.SMOKE_URL!).origin)
  const visitor = await (await browser.newContext()).newPage()
  const response = await visitor.goto(link)
  expect(response!.status()).toBe(200)
  const html = await response!.text()
  expect(html).toContain('李四')
  expect(html).not.toContain('13900002222')
  await visitor.close()
  await page.keyboard.press('Escape')

  const preview = await pagesOfPreview(page)
  await page.goto(`/print/${id}?locale=zh`)
  await expectSamePages(preview, page)

  expect((await page.request.get('/api/admin/stats')).status()).toBe(403)
  mkdirSync('.data', { recursive: true })
  writeFileSync(STATE, JSON.stringify({ id, link, ...await snapshot(page, id, link) }))
})

test('重新部署后账号、简历、头像和分享不变', async ({ page }) => {
  test.skip(phase !== 'verify')
  const { id, link, ...expected } = JSON.parse(readFileSync(STATE, 'utf8'))
  await login(page)
  expect(await snapshot(page, id, link)).toEqual(expected)
  await page.goto(`/editor/${id}`)
  await expect(page.getByLabel('姓名')).toHaveValue('李四🌟')
  await expect(page.getByTestId('resume-page').locator('.rz-avatar')).toBeVisible()
})

test('注销测试账号后数据不可访问', async ({ page }) => {
  test.skip(phase !== 'cleanup')
  const { link } = JSON.parse(readFileSync(STATE, 'utf8'))
  await login(page)
  const origin = new URL(process.env.SMOKE_URL!).origin
  const removed = await page.request.post('/api/auth/delete-user', { headers: { origin }, data: { password } })
  expect(removed.status()).toBe(200)
  expect((await page.request.get(link.replace('/s/', '/api/share/'))).status()).toBe(404)
  const again = await page.request.post('/api/auth/sign-in/email', { headers: { origin }, data: { email, password } })
  expect(again.status()).toBe(401)
})
