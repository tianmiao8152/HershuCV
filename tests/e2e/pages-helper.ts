import { expect, type Page } from '@playwright/test'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { ResumeDocument, ResumeTemplate } from '../../shared/schemas/resume'
import { createEmptyDocument } from '../../shared/utils/resume'

/** 去掉空白、列表符号和字形差异，只比较文字本身。 */
const normalize = (text: string) => text.normalize('NFKC').replace(/[\s•◦▪\u200B]/g, '')

export async function pagesOfPreview(page: Page): Promise<string[]> {
  await expect(page.locator('.rz-root[data-ready]')).toBeAttached()
  return (await page.getByTestId('resume-page').evaluateAll(nodes => nodes.map((node) => {
    // 按文字在页面中的位置收集，与 PDF 的提取顺序无关
    return node.textContent ?? ''
  }))).map(normalize)
}

export async function pagesOfPdf(page: Page): Promise<{ text: string[], sizes: number[][] }> {
  const data = new Uint8Array(await page.pdf({ preferCSSPageSize: true, printBackground: true }))
  const task = getDocument({ data, verbosity: 0 })
  const pdf = await task.promise
  const text: string[] = []
  const sizes: number[][] = []
  for (let number = 1; number <= pdf.numPages; number++) {
    const current = await pdf.getPage(number)
    const content = await current.getTextContent()
    const raw = content.items.map(item => 'str' in item ? item.str : '').join('')
    // 复制出来的应是普通汉字，不能是部首、兼容字形或私有编码
    expect(raw).not.toMatch(/[\u2E80-\u2FDF\uE000-\uFAFF\uFFFD]/)
    text.push(normalize(raw))
    sizes.push(current.view.slice(2))
  }
  await task.destroy()
  return { text, sizes }
}

const sorted = (text: string) => [...text].sort().join('')

/** 逐页比较预览与 PDF 的文字，并确认没有内容超出纸张。 */
/** PDF 第一页的原始文字，保留空格。 */
export async function rawTextOfPdf(page: Page): Promise<string> {
  const task = getDocument({ data: new Uint8Array(await page.pdf({ preferCSSPageSize: true, printBackground: true })), verbosity: 0 })
  const content = await (await (await task.promise).getPage(1)).getTextContent()
  await task.destroy()
  return content.items.map(item => 'str' in item ? item.str + (item.hasEOL ? '\n' : '') : '').join('')
}

export async function expectSamePages(preview: string[], page: Page) {
  const printed = await pagesOfPreview(page)
  expect(printed).toEqual(preview)
  const overflow = await page.getByTestId('resume-page').evaluateAll(nodes => nodes.flatMap((node) => {
    const sheet = node.getBoundingClientRect()
    return [...node.querySelectorAll('.rz-block')].filter(block => block.getBoundingClientRect().bottom > sheet.bottom + 0.5).map(block => block.textContent)
  }))
  expect(overflow).toEqual([])
  const { text, sizes } = await pagesOfPdf(page)
  expect(text).toHaveLength(preview.length)
  // 两栏版式的提取顺序可能不同，因此比较每页的字符集合
  expect(text.map(sorted)).toEqual(preview.map(sorted))
  for (const [width, height] of sizes) {
    expect(Math.abs(width! - 595.28)).toBeLessThan(1.5)
    expect(Math.abs(height! - 841.89)).toBeLessThan(1.5)
  }
}

export function longDocument(template: ResumeTemplate, kind: 'single' | 'multi' | 'long'): ResumeDocument {
  const document = createEmptyDocument(template)
  for (const module of document.modules) {
    if (module.type === 'basic') {
      Object.assign(module.items[0]!, { name: { zh: '测试用户', en: 'Test User' }, phone: '13800000000', email: 'tester@example.com' })
    } else if (module.type === 'work') {
      const first = module.items[0]!
      const count = kind === 'multi' ? 9 : 1
      module.items = Array.from({ length: count }, (_, index) => ({
        ...first,
        id: `work_${index}`,
        organization: { zh: `第${index + 1}家公司`, en: `Company ${index + 1}` },
        role: { zh: '工程师', en: 'Engineer' },
        startDate: '2020-01',
        endDate: 'present' as const,
        tags: ['Vue', 'Node'],
        description: kind === 'long'
          // 单个段落超过两页，只能按行拆开
          ? { zh: Array.from({ length: 260 }, (_, line) => `第${line}句负责核心模块的设计与实现，improved reliability 并补充自动化测试。`).join(''), en: 'Improved reliability and wrote documentation. '.repeat(260).trim() }
          : {
              zh: Array.from({ length: 5 }, (_, line) => `- 第${line + 1}项：负责核心模块的**设计与实现**，梳理接口约定，improved reliability and kept docs up to date`).join('\n'),
              en: Array.from({ length: 5 }, (_, line) => `- Item ${line + 1}: designed and built the core module, improved reliability and kept the documentation up to date`).join('\n')
            }
      }))
    } else if (module.type === 'skills') {
      module.items[0]!.category = { zh: '前端', en: 'Frontend' }
      module.items[0]!.keywords = [{ zh: '组件设计', en: 'Components' }]
    }
  }
  return document
}
