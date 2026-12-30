import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { BRAND } from '../../shared/brand'
import { startServer, type ServerHandle } from './server-helper'

let dataDir: string
let server: ServerHandle

test.beforeAll(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'hershucv-brand-'))
  server = await startServer(dataDir, { APP_URL: 'https://cv.example.com' })
})
test.afterAll(async () => {
  await server?.stop()
  await rm(dataDir, { recursive: true, force: true, maxRetries: 5 })
})

test('首页标题、描述、分享信息和品牌区一致，图标都能打开', async ({ page }) => {
  await page.goto(`${server.baseURL}/`)
  await expect(page).toHaveTitle(BRAND.title)
  const content = (selector: string) => page.locator(selector).getAttribute('content')
  expect(await content('meta[name="description"]')).toBe(BRAND.description)
  expect(await content('meta[property="og:title"]')).toBe(BRAND.title)
  expect(await content('meta[property="og:image"]')).toBe('https://cv.example.com/og.png')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(BRAND.name)
  await expect(page.getByRole('main').getByText(BRAND.slogan)).toBeVisible()
  await expect(page.getByRole('link', { name: `${BRAND.name} 首页` })).toBeVisible()

  // 首页示例：头像能显示，内容在一页内完整
  const paper = page.locator('.rz-pages')
  await expect(paper).toContainText('奶娃同城')
  await expect(paper).toContainText('暂作参考处理')
  await expect.poll(() => paper.locator('.rz-avatar').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)

  const links = await page.locator('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]').evaluateAll(items => items.map(item => item.getAttribute('href')!))
  expect(links).toHaveLength(4)
  for (const path of [...links, '/og.png', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png']) {
    const response = await page.request.get(server.baseURL + path)
    expect(response.status(), path).toBe(200)
    expect(response.headers()['content-type'], path).toMatch(/^image\/|manifest\+json/)
  }
})

test('各页面标题带站点名', async ({ page }) => {
  for (const [path, title] of [['/templates', '简历模板'], ['/login', '登录'], ['/resumes', '我的简历'], ['/privacy', '隐私政策']]) {
    await page.goto(server.baseURL + path)
    await expect(page).toHaveTitle(`${title} · ${BRAND.shortName}`)
  }
})
