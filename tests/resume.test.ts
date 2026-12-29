import { describe, expect, it } from 'vitest'
import { createResumeSchema, resumeDocumentSchema, updateResumeSchema } from '../shared/schemas/resume'
import { createEmptyDocument, hideDocumentContact, keepDocumentLocales, keepVisibleContent } from '../shared/utils/resume'

describe('简历结构', () => {
  it('空白文档及各种分享过滤结果都符合结构', () => {
    const document = { ...createEmptyDocument(), styleOverrides: { zh: { fontSize: 12 }, en: { fontSize: 13 } } }
    for (const item of [document, hideDocumentContact(document), keepVisibleContent(document), keepDocumentLocales(document, ['en'])]) {
      expect(resumeDocumentSchema.safeParse(item).error).toBeUndefined()
    }
    expect(keepDocumentLocales(document, ['en']).styleOverrides).toEqual({ en: { fontSize: 13 } })
  })

  it('过滤语言不修改原文档', () => {
    const document = createEmptyDocument()
    const before = structuredClone(document)
    expect(keepDocumentLocales(document, ['zh']).modules[1]!.title).toEqual({ zh: '教育经历', en: '' })
    expect(document).toEqual(before)
  })

  it.each([
    ['未知字段', { extra: 1 }],
    ['重复语言', { locales: ['zh', 'zh'] }],
    ['未知模板', { template: 'x' }],
    ['重复模块', { modules: [createEmptyDocument().modules[0], createEmptyDocument().modules[0]] }]
  ])('拒绝%s', (_, change) => {
    expect(resumeDocumentSchema.safeParse({ ...createEmptyDocument(), ...change }).success).toBe(false)
  })

  it('拒绝 javascript: 链接', () => {
    const document = createEmptyDocument()
    Object.assign(document.modules[0]!.items[0]!, { website: 'javascript:alert(1)' })
    expect(resumeDocumentSchema.safeParse(document).success).toBe(false)
  })

  it('更新必须带版本号和至少一项修改；模板与复制互斥', () => {
    expect(updateResumeSchema.safeParse({ title: 'a' }).success).toBe(false)
    expect(updateResumeSchema.safeParse({ revision: 1 }).success).toBe(false)
    const id = '00000000-0000-4000-8000-000000000000'
    expect(createResumeSchema.safeParse({ templateId: id, copyResumeId: id }).success).toBe(false)
  })
})
