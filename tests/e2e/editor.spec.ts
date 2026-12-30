import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { RESUME_TEMPLATES, type ResumeDocument } from '../../shared/schemas/resume'
import { expectSamePages, longDocument, pagesOfPreview } from './pages-helper'
import { startServer, type ServerHandle } from './server-helper'

const ADMIN = 'admin@hershucv.test'
const PASSWORD = 'correct horse 1'

let server: ServerHandle
let dataDir: string
const problems: string[] = []

test.beforeAll(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'hershucv-editor-'))
  server = await startServer(dataDir, { ADMIN_EMAIL: ADMIN })
})
test.afterAll(async () => {
  await server?.stop()
  await rm(dataDir, { recursive: true, force: true, maxRetries: 5 })
})
test.beforeEach(({ page }) => {
  problems.length = 0
  page.on('pageerror', error => problems.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) problems.push(message.text())
  })
})
test.afterEach(() => {
  expect(problems).toEqual([])
})

const url = (path: string) => server.baseURL + path
const status = (page: Page) => page.getByTestId('save-status')

async function register(page: Page, name: string) {
  const email = name.includes('@') ? name : `${name}@hershucv.test`
  await page.goto(url('/login'))
  await page.getByRole('button', { name: '注册账号' }).click()
  await page.getByLabel('昵称').fill(name)
  await page.getByLabel('邮箱').fill(email)
  await page.getByLabel('密码', { exact: true }).fill(PASSWORD)
  await page.getByLabel('重复密码').fill(PASSWORD)
  await page.getByRole('button', { name: '注册', exact: true }).click()
  await expect(page).toHaveURL(url('/resumes'))
}

/** 通过列表页的“导入 JSON”放入准备好的内容，返回编辑器地址。 */
async function importDocument(page: Page, title: string, document: ResumeDocument) {
  await page.goto(url('/resumes'))
  await expect(page.getByText('正在读取…')).toBeHidden()
  await page.getByTestId('import-file').setInputFiles({
    name: 'resume.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ format: 'hershucv', version: 1, title, document }))
  })
  await page.getByRole('link', { name: title, exact: true }).click()
  await expect(page.getByTestId('preview-bar')).toContainText('共')
  return page.url()
}

const chooseModule = (page: Page, name: string) => page.getByRole('navigation', { name: '简历模块' }).getByRole('button', { name, exact: true }).click()

test('免登录完成双语简历：刷新后恢复，中英文分别打印', async ({ page }) => {
  await page.goto(url('/'))
  await page.getByRole('button', { name: '新建空白简历' }).click()
  await expect(page).toHaveURL(/\/editor\/local_/)
  const editor = page.url()

  await page.getByLabel('姓名').fill('张三')
  await page.getByLabel('电话').fill('13900001111')
  await chooseModule(page, '工作经历')
  await page.getByLabel('公司名称').fill('远山科技')
  await page.getByLabel('开始时间').fill('2023.5')
  await page.getByLabel('至今').click()
  await page.getByLabel('内容').fill('- 负责**核心系统**')

  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByText('缺少英文，导出时不显示').first()).toBeVisible()
  await page.getByLabel('公司名称').fill('Farhill Tech')
  await expect(status(page)).toContainText('已保存到本机')
  await page.reload()

  await expect(page.getByLabel('姓名')).toHaveValue('张三')
  const chinese = await pagesOfPreview(page)
  expect(chinese.join('')).toContain('远山科技2023.05–至今')
  expect(chinese.join('')).not.toContain('Farhill')

  const id = editor.split('/').pop()
  await page.goto(url(`/print/${id}?locale=en`))
  const english = await pagesOfPreview(page)
  expect(english.join('')).toContain('FarhillTechMay2023–Present')
  expect(english.join('')).not.toMatch(/[\u4E00-\u9FFF]/)
  await expectSamePages(english, page)
  await page.goto(url(`/print/${id}?locale=zh`))
  await expectSamePages(chinese, page)
})

for (const template of RESUME_TEMPLATES) {
  test(`${template} 版式：单页、多页、超长段落的预览与 PDF 逐页一致`, async ({ page }) => {
    for (const kind of ['single', 'multi', 'long'] as const) {
      const editor = await importDocument(page, `${template}-${kind}`, longDocument(template, kind))
      const preview = await pagesOfPreview(page)
      if (kind === 'single') expect(preview).toHaveLength(1)
      else expect(preview.length).toBeGreaterThan(1)
      if (kind === 'long') expect(preview.join('')).toContain('第259句负责核心模块的设计与实现')
      // 标题和条目名称不能单独留在页尾
      for (const sheet of await page.getByTestId('resume-page').all()) {
        await expect(sheet.locator('.rz-main > .rz-block').last()).not.toHaveClass(/rz-heading|rz-item/)
      }
      await page.goto(editor.replace('/editor/', '/print/'))
      await expectSamePages(preview, page)
    }
  })

  test(`${template} 版式：智能一页可预览、应用和撤销，只影响当前语言`, async ({ page }) => {
    const document = longDocument(template, 'multi')
    for (const module of document.modules) if (module.type === 'work') module.items.splice(5)
    const editor = await importDocument(page, `fit-${template}`, document)
    const before = await pagesOfPreview(page)
    expect(before.length).toBeGreaterThan(1)
    const bar = page.getByTestId('preview-bar')
    await page.getByRole('button', { name: '智能一页' }).click()
    await expect(bar).toContainText('预览：已压缩到一页')
    await expect(page.getByTestId('resume-page')).toHaveCount(1)
    await bar.getByRole('button', { name: '应用' }).click()
    await expect(bar).toContainText('共 1 页')
    await expect(status(page)).toContainText('已保存')
    const fitted = await pagesOfPreview(page)

    const print = await page.context().newPage()
    await print.goto(editor.replace('/editor/', '/print/'))
    await expectSamePages(fitted, print)
    await print.close()

    await page.getByRole('button', { name: 'English' }).click()
    await expect(bar).toContainText('正文 14px')
    await page.getByRole('button', { name: '中文' }).click()
    await bar.getByRole('button', { name: '撤销智能一页' }).click()
    await expect(bar).toContainText(`共 ${before.length} 页`)
  })
}

test('内容过多时，智能一页提示需要精简', async ({ page }) => {
  await importDocument(page, '过长', longDocument('simple', 'long'))
  await page.getByRole('button', { name: '智能一页' }).click()
  await expect(page.getByTestId('preview-bar')).toContainText(/仍超出约 \d+ 行/)
})

test('模块可添加、拖拽排序、隐藏和删除撤销；头像可裁剪上传', async ({ page }) => {
  await page.goto(url('/templates'))
  await page.getByRole('button', { name: '使用模板：应届生' }).click()
  await expect(page).toHaveURL(/\/editor\//)
  const modules = page.getByTestId('module')
  await expect(modules).toHaveCount(6)

  await page.getByRole('button', { name: '添加模块' }).click()
  await page.getByRole('menuitem', { name: '自定义模块' }).click()
  await page.getByLabel('模块标题').fill('兴趣爱好')
  await page.getByLabel('内容').fill('长跑')
  await expect(modules).toHaveCount(7)

  const handle = modules.last().locator('.module-handle')
  await handle.hover()
  const start = (await handle.boundingBox())!
  const target = (await modules.nth(1).boundingBox())!
  await page.mouse.down()
  // 拖拽库在移动动画期间忽略事件，需要稍作停顿
  await page.mouse.move(start.x + 10, start.y - 10, { steps: 5 })
  await page.waitForTimeout(200)
  await page.mouse.move(target.x + 20, target.y + 20, { steps: 20 })
  await page.waitForTimeout(300)
  await page.mouse.move(target.x + 20, target.y + 8, { steps: 5 })
  await page.waitForTimeout(300)
  await page.mouse.up()
  await expect(modules.nth(1)).toContainText('兴趣爱好')

  await page.getByRole('button', { name: '兴趣爱好：更多操作' }).click()
  await page.getByRole('menuitem', { name: '隐藏' }).click()
  await expect.poll(async () => (await pagesOfPreview(page)).join('')).not.toContain('长跑')
  await page.getByRole('button', { name: '兴趣爱好：更多操作' }).click()
  await page.getByRole('menuitem', { name: '删除模块' }).click()
  await expect(modules).toHaveCount(6)
  await page.getByRole('button', { name: '撤销' }).click()
  await expect(modules).toHaveCount(7)

  await chooseModule(page, '基本信息')
  await page.getByRole('button', { name: '上传头像' }).click()
  const image = new PNG({ width: 400, height: 300 })
  image.data.fill(180)
  await page.getByTestId('avatar-file').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG.sync.write(image) })
  await page.getByRole('button', { name: '保存头像' }).click()
  await expect(page.getByAltText('头像')).toBeVisible()
  await expect(status(page)).toContainText('已保存')
  await page.reload()
  const avatar = page.getByTestId('resume-page').locator('.rz-avatar')
  await expect(avatar).toBeVisible()
  expect(await avatar.evaluate((node: HTMLImageElement) => [node.naturalWidth, node.naturalHeight])).toEqual([480, 640])
})

test('登录到打印：导入草稿、自动保存、分享、打印', async ({ page, browser }) => {
  await importDocument(page, '待导入', longDocument('simple', 'single'))
  await register(page, 'cloud')
  await expect(page.getByRole('dialog')).toContainText('把本机草稿导入账号')
  await page.getByRole('button', { name: '导入', exact: true }).click()
  await expect(page.getByRole('region', { name: '账号中的简历' })).toContainText('待导入')
  await expect(page.getByRole('region', { name: '本机草稿' })).toBeHidden()

  await page.getByRole('link', { name: '待导入' }).click()
  await expect(page).toHaveURL(/\/editor\/[0-9a-f-]{36}$/)
  await page.getByLabel('姓名').fill('李四')
  await expect(status(page)).toContainText('已保存')
  await page.reload()
  await expect(page.getByLabel('姓名')).toHaveValue('李四')

  // 断网时修改保存在本机，刷新后恢复并继续提交
  await page.route('**/api/resumes/*', route => route.request().method() === 'PUT' ? route.abort() : route.continue())
  await page.getByLabel('姓名').fill('王五')
  await expect(status(page)).toContainText('保存失败')
  await page.unroute('**/api/resumes/*')
  await page.reload()
  await expect(page.getByLabel('姓名')).toHaveValue('王五')
  await expect(status(page)).toContainText('已保存')

  await page.getByRole('button', { name: '分享' }).click()
  await page.getByRole('switch', { name: '开启分享' }).click()
  await page.getByRole('button', { name: '保存分享设置' }).click()
  const link = await page.getByLabel('分享链接').inputValue()
  const visitor = await browser.newPage()
  const response = await visitor.goto(link)
  expect(response!.headers()['x-robots-tag']).toContain('noindex')
  const html = await response!.text()
  expect(html).toContain('王五')
  expect(html).not.toContain('13800000000')
  expect(html).not.toContain('tester@example.com')
  await expect(visitor.getByTestId('resume-page')).toHaveCount(1)
  await visitor.close()
  await page.keyboard.press('Escape')

  await page.context().addInitScript(() => {
    window.print = () => {
      document.documentElement.dataset.printed = 'yes'
    }
  })
  const preview = await pagesOfPreview(page)
  await page.getByRole('button', { name: '导出' }).click()
  const popup = page.waitForEvent('popup')
  await page.getByRole('menuitem', { name: '（中文）' }).click()
  const print = await popup
  await expect(print.locator('html')).toHaveAttribute('data-printed', 'yes')
  await expect(print).toHaveTitle('待导入')
  await expectSamePages(preview, print)
})

test('两处同时修改时由用户选择，不静默覆盖', async ({ page }) => {
  await register(page, 'conflict')
  const editor = await importDocument(page, '冲突测试', longDocument('simple', 'single'))
  const other = await page.context().newPage()
  await other.goto(editor)
  await other.getByLabel('姓名').fill('另一处')
  await expect(status(other)).toContainText('已保存')
  await expect.poll(async () => (await (await page.request.get(editor.replace('/editor/', '/api/resumes/'))).json()).resume.revision).toBe(2)

  await page.getByLabel('姓名').fill('当前页')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('在其他位置被修改过')
  // 选择之前刷新，仍然提示冲突
  await page.waitForTimeout(500)
  await page.reload()
  await expect(dialog).toContainText('在其他位置被修改过')
  await dialog.getByRole('button', { name: '两份都保留' }).click()
  await expect(page.getByLabel('姓名')).toHaveValue('另一处')
  await page.goto(url('/resumes'))
  await expect(page.getByTestId('resume-card')).toHaveCount(2)
  await page.getByRole('link', { name: '冲突副本' }).click()
  await expect(page.getByLabel('姓名')).toHaveValue('当前页')
})

test('管理后台：普通用户被拒绝；禁用用户、发布模板、公告和注册开关生效', async ({ page, browser }) => {
  const member = await browser.newPage()
  await register(member, 'member')
  for (const [method, path] of [['GET', 'stats'], ['GET', 'users'], ['GET', 'templates'], ['GET', 'settings'], ['GET', 'audit'], ['PUT', 'settings'], ['PATCH', 'users/x'], ['POST', 'templates']] as const) {
    const response = await member.request.fetch(url(`/api/admin/${path}`), { method, ...(method !== 'GET' && { data: {} }) })
    expect(response.status(), `${method} ${path}`).toBe(403)
  }
  expect((await (await browser.newContext()).request.get(url('/api/admin/stats'))).status()).toBe(401)

  await register(page, ADMIN)
  await importDocument(page, '公开模板', longDocument('modern', 'single'))
  await page.goto(url('/admin'))
  await expect(page.getByText('云端简历')).toBeVisible()

  // 切换栏目较慢时显示加载状态，不停留在原来的内容
  await page.route('**/api/admin/users*', async (route) => {
    await new Promise(done => setTimeout(done, 1500))
    await route.continue()
  })
  await page.getByRole('link', { name: '用户', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: '正在读取' })).toBeVisible()
  await expect(page.getByText('云端简历')).toBeHidden()
  await expect(page.getByTestId('user-row').first()).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: '正在读取' })).toBeHidden()
  await page.unroute('**/api/admin/users*')

  await page.goto(url('/admin/templates'))
  await page.getByRole('button', { name: '新建模板' }).click()
  await page.getByRole('combobox', { name: '内容来自我的简历' }).click()
  await page.getByRole('option', { name: '公开模板' }).click()
  await page.getByLabel('标题').fill('后台模板')
  await page.getByRole('switch', { name: '发布' }).click()
  await page.getByRole('button', { name: '保存模板' }).click()
  await expect(page.getByTestId('template-row')).toContainText('已发布')
  await member.goto(url('/templates'))
  await expect(member.getByRole('heading', { name: '后台模板' })).toBeVisible()

  await page.goto(url('/admin/users'))
  await page.getByLabel('搜索邮箱或昵称').fill('member@')
  await page.getByRole('button', { name: '搜索' }).click()
  await expect(page.getByTestId('user-row')).toHaveCount(1)
  await page.getByRole('button', { name: '禁用' }).click()
  await page.getByRole('button', { name: '确认' }).click()
  await expect(page.getByTestId('user-row')).toContainText('已禁用')
  expect((await member.request.get(url('/api/resumes'))).status()).toBe(401)

  await page.goto(url('/admin/settings'))
  await page.getByRole('switch', { name: '开放注册' }).click()
  await page.getByLabel('公告').fill('周日凌晨维护')
  await page.getByRole('button', { name: '保存设置' }).click()
  await expect(page.getByRole('cell', { name: '修改系统设置' })).toBeVisible()
  const visitor = await (await browser.newContext()).newPage()
  await visitor.goto(url('/login'))
  await expect(visitor.getByText('周日凌晨维护')).toBeVisible()
  await expect(visitor.getByText('本站暂未开放注册')).toBeVisible()
  const denied = await visitor.request.post(url('/api/auth/sign-up/email'), { headers: { origin: server.baseURL }, data: { email: 'late@hershucv.test', password: PASSWORD, name: 'late' } })
  expect(denied.ok()).toBe(false)
  expect((await denied.json()).message).toContain('暂未开放注册')

  await page.getByRole('switch', { name: '开放注册' }).click()
  await page.getByRole('button', { name: '保存设置' }).click()
  await expect.poll(async () => (await (await visitor.request.get(url('/api/auth-options'))).json()).registration).toBe(true)
})

test('手机宽度可以编辑和预览，页面不横向溢出', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 })
  for (const path of ['/', '/templates', '/resumes', '/login']) {
    await page.goto(url(path))
    await expect(page.locator('main')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(375)
  }
  await page.goto(url('/resumes'))
  await page.getByRole('button', { name: '新建空白简历' }).click()
  await page.getByLabel('姓名').fill('手机用户')
  await page.getByRole('button', { name: '预览', exact: true }).click()
  const sheet = page.getByTestId('resume-page')
  await expect(sheet).toContainText('手机用户')
  await expect.poll(async () => (await sheet.boundingBox())!.width).toBeLessThan(375)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
})
