import { describe, expect, it } from 'vitest'
import { mergeKeywords } from '../app/utils/keywords'
import { buildFlows, formatDate, formatRange, splitMarkdown } from '../app/utils/resume-blocks'
import { stableStringify } from '../app/utils/stable-stringify'
import { resumeDocumentSchema, MODULE_TYPES } from '../shared/schemas/resume'
import { createEmptyDocument, createModule } from '../shared/utils/resume'
import { HOME_SAMPLE, SAMPLE_TEMPLATES } from '../shared/utils/sample-templates'

describe('Markdown', () => {
  it('按段落和列表项拆分，有序列表保留序号，嵌套列表不拆散', () => {
    const pieces = splitMarkdown('第一段\n\n- 甲\n  - 甲一\n- 乙\n\n3. 三\n4. 四')
    expect(pieces).toHaveLength(5)
    expect(pieces[1]).toContain('甲一')
    expect(pieces[2]).toMatch(/^<ul><li>乙<\/li>\s*<\/ul>$/)
    expect(pieces[3]).toContain('<ol start="3">')
    expect(pieces[4]).toContain('<ol start="4">')
  })

  it('不输出原始 HTML、脚本链接和外部图片', () => {
    const html = splitMarkdown('<img src=x onerror=alert(1)>\n\n[点我](javascript:alert(1))\n\n![图](https://example.com/a.png)').join('')
    expect(html).not.toContain('<img')
    expect(html).not.toContain('href="javascript')
    expect(html).toContain('&lt;img')
  })
})

describe('按语言生成内容', () => {
  it('日期格式', () => {
    expect(formatDate('2024-09', 'zh')).toBe('2024.09')
    expect(formatDate('2024-09', 'en')).toBe('Sep 2024')
    expect(formatDate('2024', 'en')).toBe('2024')
    expect(formatRange('2024-09', 'present', 'zh')).toBe('2024.09 – 至今')
    expect(formatRange(undefined, undefined, 'zh')).toBe('')
  })

  it('缺少译文时不混入另一种语言，空模块不输出标题', () => {
    const document = createEmptyDocument()
    const work = document.modules.find(module => module.type === 'work')!
    work.items[0]!.organization.zh = '只有中文'
    expect(JSON.stringify(buildFlows(document, 'zh'))).toContain('只有中文')
    const english = buildFlows(document, 'en')
    expect(JSON.stringify(english)).not.toContain('只有中文')
    expect(english.main.filter(block => block.kind === 'heading')).toHaveLength(0)
  })

  it('隐藏的模块和条目不输出', () => {
    const document = structuredClone(SAMPLE_TEMPLATES[1]!.document)
    const work = document.modules.find(module => module.type === 'work')!
    work.items[0]!.visible = false
    document.modules.find(module => module.type === 'skills')!.visible = false
    const text = JSON.stringify(buildFlows(document, 'zh'))
    expect(text).not.toContain('远帆物流')
    expect(text).toContain('小麦零售')
    expect(text).not.toContain('Kubernetes')
  })
})

it('自带模板和每种新建模块都符合保存结构，且中英文齐全', () => {
  for (const { document } of SAMPLE_TEMPLATES) {
    expect(resumeDocumentSchema.safeParse(document).error).toBeUndefined()
    expect(buildFlows(document, 'en').main.length).toBe(buildFlows(document, 'zh').main.length)
  }
  expect(resumeDocumentSchema.safeParse(HOME_SAMPLE).error).toBeUndefined()
  const document = createEmptyDocument()
  document.modules = [...MODULE_TYPES, 'custom' as const].map(createModule)
  expect(resumeDocumentSchema.safeParse(document).error).toBeUndefined()
})

describe('关键词保持中英文对应', () => {
  const old = [{ zh: '甲', en: 'A' }, { zh: '乙', en: 'B' }, { zh: '丙', en: 'C' }]
  it('删除中间的词不会错位，另一种语言仍保留', () => {
    expect(mergeKeywords(old, ['甲', '丙'], 'zh')).toEqual([old[0], old[2], { zh: '', en: 'B' }])
  })
  it('中间插入与逐个补译', () => {
    expect(mergeKeywords(old, ['甲', '新', '乙', '丙'], 'zh')[1]).toEqual({ zh: '新', en: '' })
    const half = mergeKeywords([{ zh: '甲', en: '' }, { zh: '乙', en: '' }], ['A'], 'en')
    expect(mergeKeywords(half, ['A', 'B'], 'en')).toEqual(old.slice(0, 2))
  })
  it('改字时保留译文', () => {
    expect(mergeKeywords(old, ['甲', '乙乙', '丙'], 'zh')[1]).toEqual({ zh: '乙乙', en: 'B' })
  })
})

it('内容比较不受键顺序影响', () => {
  expect(stableStringify({ b: [{ d: 1, c: 2 }], a: 1 })).toBe(stableStringify({ a: 1, b: [{ c: 2, d: 1 }] }))
})
