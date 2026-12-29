/** 简历文档的基础类型。完整字段由编辑器阶段补充，数据库 jsonb 列使用这里的顶层结构。 */
export interface Localized {
  zh: string
  en: string
}

export type ResumeTemplate = 'simple' | 'classic' | 'modern' | 'creative'
export type ResumeLocale = 'zh' | 'en'

export type ResumeStyle = Record<string, string | number | boolean | undefined>

export interface ResumeModule {
  id: string
  type: string
  title: Localized
  visible: boolean
  items: unknown[]
}

export interface ResumeDocument {
  schemaVersion: 1
  template: ResumeTemplate
  locales: ResumeLocale[]
  modules: ResumeModule[]
  style: ResumeStyle
  styleOverrides?: Partial<Record<ResumeLocale, Partial<ResumeStyle>>>
}
