import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { startServer, type ServerHandle } from './server-helper'

const ID = 'test12345'
const dirs: string[] = []
let enabled: ServerHandle
let disabled: ServerHandle

test.beforeAll(async () => {
  for (const env of [{ NUXT_PUBLIC_CLARITY_PROJECT_ID: ID }, {}]) {
    const dir = await mkdtemp(join(tmpdir(), 'hershucv-clarity-'))
    dirs.push(dir)
    const server = await startServer(dir, env)
    if (dirs.length === 1) enabled = server
    else disabled = server
  }
})
test.afterAll(async () => {
  await enabled?.stop()
  await disabled?.stop()
  for (const dir of dirs) await rm(dir, { recursive: true, force: true, maxRetries: 5 })
})

/** 拦截全部 Clarity 请求，不向真实服务发送数据。 */
async function capture(page: Page) {
  const requests: string[] = []
  await page.route(/clarity\.ms|bing\.com/, (route) => {
    requests.push(route.request().url())
    return route.fulfill({ contentType: 'text/javascript', body: 'window.__clarityLoads = (window.__clarityLoads ?? 0) + 1' })
  })
  return requests
}
const loaded = (page: Page) => page.evaluate(() => 'clarity' in window)

test('没有配置项目 ID 时不加载 Clarity，隐私政策说明不使用统计', async ({ page }) => {
  const requests = await capture(page)
  await page.goto(`${disabled.baseURL}/`, { waitUntil: 'networkidle' })
  expect(await loaded(page)).toBe(false)
  await page.goto(`${disabled.baseURL}/privacy`, { waitUntil: 'networkidle' })
  await expect(page.getByText('也不加载第三方统计脚本')).toBeVisible()
  await expect(page.getByText('Clarity')).toHaveCount(0)
  expect(requests).toEqual([])
})

test('公开页面只加载一次脚本，站内跳转不重复加载；默认遮罩，只放行公开正文', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && errors.push(message.text()))
  const requests = await capture(page)
  await page.goto(`${enabled.baseURL}/`, { waitUntil: 'networkidle' })
  await expect(page.locator('body')).toHaveAttribute('data-clarity-mask', 'true')
  await expect(page.getByRole('main')).toHaveAttribute('data-clarity-unmask', 'true')
  // 页眉中有账号信息，不能放行
  await expect(page.locator('header[data-clarity-unmask], header [data-clarity-unmask]')).toHaveCount(0)
  await page.getByRole('link', { name: '模板', exact: true }).click()
  await expect(page.getByRole('heading', { name: '简历模板' })).toBeVisible()
  await page.getByRole('link', { name: '隐私政策' }).click()
  await expect(page.getByRole('heading', { name: '访问统计' })).toBeVisible()
  await expect(page.getByText('也不加载第三方统计脚本')).toHaveCount(0)
  expect(requests).toEqual([`https://www.clarity.ms/tag/${ID}`])
  expect(await page.evaluate(() => (window as unknown as { __clarityLoads: number }).__clarityLoads)).toBe(1)
  expect(errors).toEqual([])
})

test('进入编辑、登录等页面时整页跳转，脚本不会留在这些页面', async ({ page }) => {
  await capture(page)
  await page.goto(`${enabled.baseURL}/`, { waitUntil: 'networkidle' })
  expect(await loaded(page)).toBe(true)
  await page.getByRole('button', { name: '新建空白简历' }).click()
  await page.waitForURL('**/editor/**')
  await expect(page.getByRole('textbox', { name: '简历标题' })).toBeVisible()
  expect(await loaded(page)).toBe(false)
  await expect(page.locator('[data-clarity-unmask]')).toHaveCount(0)

  await page.goBack()
  await page.waitForURL(`${enabled.baseURL}/`)
  await page.getByRole('link', { name: '我的简历' }).click()
  await page.waitForURL('**/resumes')
  await expect(page.getByText('未命名简历').first()).toBeVisible()
  expect(await loaded(page)).toBe(false)
  // 从这些页面站内返回首页也不加载
  await page.getByRole('link', { name: /首页$/ }).click()
  await expect(page.getByRole('button', { name: '新建空白简历' })).toBeVisible()
  expect(await loaded(page)).toBe(false)
})

test('直接打开含个人信息或令牌的页面时不加载', async ({ page }) => {
  const requests = await capture(page)
  for (const path of ['/login', '/login#reset=token', '/resumes', '/settings', '/admin', '/admin/users', '/editor/none', '/print/none', '/s/none']) {
    await page.goto(`${enabled.baseURL}${path}`, { waitUntil: 'networkidle' })
    expect(await loaded(page), path).toBe(false)
    await expect(page.locator('body'), path).toHaveAttribute('data-clarity-mask', 'true')
  }
  expect(requests).toEqual([])
})
