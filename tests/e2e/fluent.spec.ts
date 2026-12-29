import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { startServer, type ServerHandle } from './server-helper'

// 按 docs/界面规范.md 检查应用界面。设置 SHOTS=<目录> 时另存各页面截图，供人工查看。
const AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js')
const SHOTS = process.env.SHOTS
const BLUE = 'rgb(0, 120, 212)'
let dataDir: string
let server: ServerHandle

test.beforeAll(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'hershucv-fluent-'))
  server = await startServer(dataDir, { ADMIN_EMAIL: 'admin@hershucv.test' })
  if (SHOTS) await mkdir(SHOTS, { recursive: true })
})
test.afterAll(async () => {
  await server?.stop()
  await rm(dataDir, { recursive: true, force: true, maxRetries: 5 })
})

const css = (target: Locator, property: string) => target.evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property)

/** 检查当前页面：无横向溢出，文字对比度达标，按钮和输入框圆角为 2px，动效不超过 250ms，字体和字号在规定范围内。 */
async function audit(page: Page, name: string) {
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => Promise.all(document.getAnimations().filter(item => item.effect?.getComputedTiming().iterations !== Infinity && Number(item.effect?.getComputedTiming().duration) < 1000).map(item => item.finished.catch(() => undefined))))
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true })
  const report = await page.evaluate(() => {
    const visible = [...document.querySelectorAll<HTMLElement>('body *')].filter(item => item.checkVisibility() && !item.closest('.rz-root, .sr-only, svg'))
    const describe = (item: Element) => `${item.tagName} ${item.getAttribute('aria-label') ?? item.textContent?.trim().slice(0, 20)}`
    const seconds = (value: string) => Math.max(...value.split(',').map(Number.parseFloat))
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      radius: visible.filter(item => item.matches('.fluent-button, .fluent-input') && getComputedStyle(item).borderRadius !== '2px').map(describe),
      slow: visible.filter(item => seconds(getComputedStyle(item).transitionDuration) > 0.25).map(describe),
      fontSizes: [...new Set(visible.filter(item => [...item.childNodes].some(node => node.nodeType === 3 && node.textContent!.trim())).map(item => getComputedStyle(item).fontSize))],
      weights: [...new Set(visible.map(item => getComputedStyle(item).fontWeight))]
    }
  })
  expect.soft(report.overflow, `${name} 横向溢出`).toBeLessThanOrEqual(0)
  expect.soft(report.radius, `${name} 圆角`).toEqual([])
  expect.soft(report.slow, `${name} 动效过长`).toEqual([])
  expect.soft(['12px', '14px', '16px', '20px', '28px', '40px', '68px'], `${name} 字号`).toEqual(expect.arrayContaining(report.fontSizes))
  expect.soft(['400', '600'], `${name} 字重`).toEqual(expect.arrayContaining(report.weights))

  await page.addScriptTag({ path: AXE })
  const violations = await page.evaluate(async () => {
    const { axe } = window as unknown as { axe: { run: (context: object, options: object) => Promise<{ violations: { id: string, nodes: { target: string[], failureSummary: string }[] }[] }> } }
    const result = await axe.run({ exclude: ['.rz-root'] }, { runOnly: ['color-contrast', 'button-name', 'link-name', 'label', 'image-alt', 'aria-valid-attr-value', 'aria-allowed-attr'] })
    return result.violations.flatMap(item => item.nodes.map(node => `${item.id} ${node.target.join(' ')} ${node.failureSummary}`))
  })
  expect.soft(violations, `${name} 无障碍`).toEqual([])
}

for (const [device, width, height] of [['desktop', 1280, 800], ['mobile', 360, 740]] as const) {
  test(`全部页面符合界面规范：${device}`, async ({ browser }) => {
    test.setTimeout(180_000)
    const context = await browser.newContext({ baseURL: server.baseURL, viewport: { width, height } })
    const page = await context.newPage()
    for (const [name, path] of [['home', '/'], ['templates', '/templates'], ['login', '/login'], ['resumes-guest', '/resumes'], ['privacy', '/privacy'], ['error', '/nowhere']] as const) {
      await page.goto(path)
      await audit(page, `${device}-${name}`)
    }

    // 两种视口共用一个管理员账号；单独运行其中一个时也能完成注册
    const post = (path: string) => context.request.post(`/api/auth/${path}/email`, { headers: { Origin: server.baseURL }, data: { email: 'admin@hershucv.test', password: 'correct horse battery', name: '管理员' } })
    if ((await post('sign-in')).status() !== 200) expect((await post('sign-up')).status()).toBe(200)

    await page.goto('/templates')
    await page.getByRole('button', { name: /^使用模板/ }).nth(1).click()
    await expect(page.getByTestId('preview-bar')).toBeAttached()
    await audit(page, `${device}-editor`)
    const id = page.url().split('/editor/')[1]!
    await page.getByRole('button', { name: '版式与样式' }).click()
    await audit(page, `${device}-editor-style`)
    if (device === 'mobile') {
      await page.getByRole('button', { name: '预览', exact: true }).click()
      await audit(page, `${device}-editor-preview`)
    }
    await page.getByRole('button', { name: '导出', exact: true }).click()
    await expect(page.getByRole('menuitem').first()).toBeVisible()
    await audit(page, `${device}-menu`)
    await page.keyboard.press('Escape')

    await page.goto('/resumes')
    await expect(page.getByTestId('resume-card').first()).toBeVisible()
    await audit(page, `${device}-resumes`)
    await page.getByTestId('resume-card').first().getByRole('button', { name: '分享', exact: true }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.getByRole('dialog').getByRole('switch', { name: '开启分享' }).click()
    await page.getByRole('button', { name: '保存分享设置' }).click()
    const link = page.getByRole('textbox', { name: '分享链接' })
    await expect(link).toBeVisible()
    await audit(page, `${device}-share-dialog`)
    const shared = new URL(await link.inputValue()).pathname

    for (const [name, path] of [['settings', '/settings'], ['admin', '/admin'], ['admin-users', '/admin/users'], ['admin-templates', '/admin/templates'], ['admin-settings', '/admin/settings'], ['print', `/print/${id}`], ['shared', shared]] as const) {
      await page.goto(path)
      await expect(page.locator('h1, .rz-root').first()).toBeVisible()
      await audit(page, `${device}-${name}`)
    }
    await context.close()
  })
}

test('材质、按钮状态、输入框和焦点环符合规范', async ({ page }) => {
  await page.goto(`${server.baseURL}/login`, { waitUntil: 'networkidle' })
  expect(await css(page.locator('body'), 'background-color')).toBe('rgb(243, 242, 241)')
  const card = page.locator('.fluent-card').first()
  expect(await css(card, 'backdrop-filter')).toBe('blur(20px)')
  expect(await css(card, 'border-radius')).toBe('8px')
  expect(await css(card, 'padding-top')).toBe('24px')

  const button = page.getByRole('button', { name: '登录', exact: true })
  expect(await css(button, 'background-color')).toBe(BLUE)
  expect(await css(button, 'padding')).toBe('10px 24px')
  expect(await css(button, 'font-size')).toBe('14px')
  await button.hover()
  await expect.poll(() => css(button, 'background-color')).toBe('rgb(16, 110, 190)')
  await expect.poll(() => css(button, 'translate')).toBe('0px -2px')
  await page.mouse.down()
  await expect.poll(() => css(button, 'scale')).toBe('0.97')
  await page.mouse.move(0, 0)
  await page.mouse.up()

  const input = page.getByLabel('邮箱')
  const before = await input.boundingBox()
  await input.focus()
  expect(await css(input, 'outline')).toBe(`2px solid ${BLUE}`)
  expect(await css(input, 'outline-offset')).toBe('2px')
  expect(await input.boundingBox()).toEqual(before)
})

test('只用键盘操作时，每个停留位置都有可见的焦点环', async ({ page }) => {
  for (const path of ['/', '/login', '/templates']) {
    await page.goto(server.baseURL + path, { waitUntil: 'networkidle' })
    const seen = new Set<string>()
    for (let step = 0; step < 12; step++) {
      await page.keyboard.press('Tab')
      const focused = page.locator(':focus')
      if (!await focused.count()) break
      seen.add(await focused.evaluate(element => element.outerHTML.slice(0, 200)))
      expect(await css(focused, 'outline'), `${path} 第 ${step + 1} 次`).toBe(`2px solid ${BLUE}`)
    }
    expect(seen.size, path).toBeGreaterThan(4)
  }
})

test('减少动态效果时没有位移和过渡；打印时不带界面底色', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(server.baseURL, { waitUntil: 'networkidle' })
  const button = page.getByRole('button', { name: '新建空白简历' })
  expect(Number.parseFloat(await css(button, 'transition-duration'))).toBeLessThan(0.001)
  await button.hover()
  expect(await css(button, 'translate')).toBe('none')
  await page.emulateMedia({ media: 'print' })
  expect(await css(page.locator('body'), 'background-color')).toBe('rgb(255, 255, 255)')
})
