import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { PNG } from 'pngjs'
import { RESUME_TEMPLATES, type ResumeDocument, type ResumeTemplate } from '../../shared/schemas/resume'
import { SAMPLE_TEMPLATES } from '../../shared/utils/sample-templates'
import { expectSamePages, pagesOfPreview, rawTextOfPdf } from './pages-helper'
import { startServer, type ServerHandle } from './server-helper'

// 简历纸张的版式检查。设置 SAMPLES=<目录> 时另存样例 PDF，内容全部为虚构。
const SAMPLES = process.env.SAMPLES
let server: ServerHandle
let dataDir: string

test.beforeAll(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'hershucv-style-'))
  server = await startServer(dataDir)
  if (SAMPLES) await mkdir(SAMPLES, { recursive: true })
})
test.afterAll(async () => {
  await server?.stop()
  await rm(dataDir, { recursive: true, force: true, maxRetries: 5 })
})

const both = (text: string) => ({ zh: text, en: text })

function fictional(template: ResumeTemplate, kind: 'short' | 'pages' | 'long'): ResumeDocument {
  const document = structuredClone(SAMPLE_TEMPLATES[0]!.document)
  document.template = template
  for (const module of document.modules) {
    if (module.type === 'basic') {
      const info = module.items[0]!
      info.website = 'https://zhiyuan.example.com'
      info.links = [{ id: 'code', label: both(''), url: 'https://code.example.com/zhiyuan' }]
      if (kind === 'long') {
        info.links = Array.from({ length: 10 }, (_, index) => ({ id: `link_${index}`, label: both(''), url: `https://code.example.com/zhiyuan/${'project-'.repeat(index)}${index}` }))
      }
    } else if (module.type === 'internship' && kind === 'pages') {
      const first = module.items[0]!
      const names = ['青橙科技', '远帆物流', '云梯软件', '小麦零售', '蓝鲸互动', '北辰数据', '松果教育', '海棠医疗', '白桦出行']
      module.items = names.map((name, index) => ({ ...first, id: `item_${index}`, organization: { zh: name, en: `Company ${index + 1}` } }))
    } else if (module.type === 'internship') {
      if (kind === 'long') {
        const first = module.items[0]!
        first.organization = both('名称特别长的虚构机构'.repeat(8))
        first.role = both('Senior Frontend Engineer and Technical Writer '.repeat(3).trim())
        first.tags = Array.from({ length: 20 }, (_, index) => `很长的技术标签名称 ${index + 1}`)
        first.description = both(`- ${'连续的长段落用于检查跨页时按行拆分，每一行都应当完整显示。'.repeat(120)}\n- https://example.com/${'a'.repeat(300)}\n\n| 指标 | 说明 |\n| --- | --- |\n| 耗时 | ${'表格中的长文字'.repeat(20)} |`)
      }
    }
  }
  return document
}

async function openEditor(page: Page, title: string, document: ResumeDocument) {
  await page.goto(`${server.baseURL}/resumes`)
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

/** 逐页检查文字位置：不越过页边距、日期靠右且不与名称重叠、块之间不重叠、页尾没有孤立标题。 */
async function layoutProblems(page: Page) {
  return page.getByTestId('resume-page').evaluateAll(sheets => sheets.flatMap((sheet, number) => {
    const problems: string[] = []
    const report = (what: string, node: Element) => problems.push(`第 ${number + 1} 页 ${what}：${node.textContent?.trim().slice(0, 30)}`)
    const paper = sheet.getBoundingClientRect()
    const bottom = paper.bottom - Number.parseFloat(getComputedStyle(sheet.querySelector('.rz-main')!).paddingBottom || '0') - Number.parseFloat(getComputedStyle(sheet).paddingBottom)
    for (const column of sheet.querySelectorAll('.rz-column')) {
      const style = getComputedStyle(column)
      const box = column.getBoundingClientRect()
      const left = box.left + Number.parseFloat(style.paddingLeft)
      const right = box.right - Number.parseFloat(style.paddingRight)
      const blocks = [...column.children]
      blocks.forEach((block, index) => {
        const range = document.createRange()
        range.selectNodeContents(block)
        for (const rect of range.getClientRects()) {
          if (rect.width && (rect.left < left - 1 || rect.right > right + 1 || rect.bottom > bottom + 1)) {
            report('超出页边距', block)
            break
          }
        }
        const previous = blocks[index - 1]
        if (previous && previous.getBoundingClientRect().bottom > block.getBoundingClientRect().top + 0.5) report('与上一块重叠', block)
        const date = block.querySelector('.rz-date')
        if (date && column.matches('.rz-main')) {
          const rect = date.getBoundingClientRect()
          if (Math.abs(rect.right - right) > 1) report('日期没有靠右对齐', block)
          if (block.querySelector('.rz-item-title')!.getBoundingClientRect().right > rect.left) report('日期与名称重叠', block)
        }
      })
      const first = blocks[0]
      if (first?.matches('.rz-divided') && getComputedStyle(first, '::before').display !== 'none') report('页首多余的分割线', first)
      const last = blocks.at(-1)
      if (last?.matches('.rz-heading') || (last?.matches('.rz-item') && number < sheets.length - 1 && column.matches('.rz-main'))) report('页尾孤立标题', last)
    }
    return problems
  }))
}

for (const template of RESUME_TEMPLATES) {
  test(`${template} 版式：短简历、多页和长文本都没有截断、重叠或孤立标题`, async ({ page }) => {
    for (const kind of ['short', 'pages', 'long'] as const) {
      const title = `${template}-${kind}`
      const editor = await openEditor(page, title, fictional(template, kind))
      const preview = await pagesOfPreview(page)
      if (kind === 'short') expect(preview).toHaveLength(1)
      else expect(preview.length).toBeGreaterThan(1)
      for (const locale of ['zh', 'en']) {
        await page.goto(`${editor.replace('/editor/', '/print/')}?locale=${locale}`)
        const printed = await pagesOfPreview(page)
        if (locale === 'zh') expect(printed).toEqual(preview)
        await expectSamePages(printed, page)
        expect(await layoutProblems(page), `${title} ${locale}`).toEqual([])
      }
      if (SAMPLES) {
        await page.goto(`${editor.replace('/editor/', '/print/')}?locale=zh`)
        await pagesOfPreview(page)
        await page.pdf({ path: join(SAMPLES, `${title}.pdf`), preferCSSPageSize: true, printBackground: true })
      }
    }
  })
}

test('简洁版式的字号、间距和头像位置与参考版式一致', async ({ page }) => {
  const editor = await openEditor(page, 'reference', fictional('simple', 'short'))
  const image = new PNG({ width: 480, height: 640 })
  for (let y = 0; y < 640; y++) {
    for (let x = 0; x < 480; x++) {
      const person = Math.hypot(x - 240, y - 250) < 105 || Math.hypot((x - 240) / 1.1, y - 640) < 210
      image.data.set(person ? [245, 247, 250, 255] : [120, 144, 176, 255], (y * 480 + x) * 4)
    }
  }
  await page.getByRole('button', { name: '上传头像' }).click()
  await page.getByTestId('avatar-file').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG.sync.write(image) })
  await page.getByRole('button', { name: '保存头像' }).click()
  await expect(page.getByAltText('头像')).toBeVisible()
  await expect(page.getByTestId('save-status')).toContainText('已保存')
  await page.goto(editor.replace('/editor/', '/print/'))
  await expect(page.getByTestId('resume-page').locator('.rz-avatar')).toBeVisible()
  await expectSamePages(await pagesOfPreview(page), page)
  expect(await layoutProblems(page)).toEqual([])

  // 复制出来的名称、职位和技能分类之间有空格
  const copied = await rawTextOfPdf(page)
  expect(copied).toMatch(/东湖理工大学\s+软件工程/)
  expect(copied).toMatch(/青橙科技\s+前端开发实习生/)
  expect(copied).toMatch(/前端\s+Vue/)

  const measured = await page.getByTestId('resume-page').evaluate((sheet) => {
    const paper = sheet.getBoundingClientRect()
    const find = (selector: string) => sheet.querySelector<HTMLElement>(selector)!
    const size = (selector: string) => getComputedStyle(find(selector)).fontSize
    const name = document.createRange()
    name.selectNodeContents(find('.rz-name'))
    const nameBox = name.getBoundingClientRect()
    const avatar = find('.rz-avatar').getBoundingClientRect()
    const heading = getComputedStyle(find('.rz-heading h2'))
    return {
      margins: [avatar.top - paper.top, paper.right - avatar.right, find('.rz-heading h2').getBoundingClientRect().left - paper.left].map(Math.round),
      nameCentered: Math.abs((nameBox.left + nameBox.right) / 2 - (paper.left + paper.right) / 2) < 1,
      sizes: { name: size('.rz-name'), heading: size('.rz-heading h2'), title: size('.rz-item h3'), date: size('.rz-date'), body: size('.rz-html') },
      bodyLine: getComputedStyle(find('.rz-html')).lineHeight,
      rule: [heading.borderBottomWidth, heading.borderBottomColor],
      ruleToText: Math.round(find('.rz-item-title').getBoundingClientRect().top - find('.rz-heading h2').getBoundingClientRect().bottom),
      sameLine: Math.abs(find('.rz-item h3').getBoundingClientRect().top - find('.rz-date').getBoundingClientRect().top) < 3
    }
  })
  expect(measured).toEqual({
    margins: [36, 36, 36],
    nameCentered: true,
    sizes: { name: '20px', heading: '16px', title: '14px', date: '14px', body: '14px' },
    bodyLine: '21px',
    rule: ['1px', 'rgb(22, 119, 255)'],
    ruleToText: 8,
    sameLine: true
  })
  if (SAMPLES) await page.pdf({ path: join(SAMPLES, 'simple-avatar.pdf'), preferCSSPageSize: true, printBackground: true })
})
