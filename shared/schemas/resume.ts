import { z } from 'zod'

/** 简历文档结构（前后端共用）：保存时按本文件校验，分享页也按本文件解析。 */

export const RESUME_TEMPLATES = ['simple', 'classic', 'modern', 'creative'] as const
export const RESUME_LOCALES = ['zh', 'en'] as const

export const resumeTemplateSchema = z.enum(RESUME_TEMPLATES)
export const resumeLocaleSchema = z.enum(RESUME_LOCALES)

export type ResumeTemplate = z.infer<typeof resumeTemplateSchema>
export type ResumeLocale = z.infer<typeof resumeLocaleSchema>

const idSchema = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/, 'ID 只能包含字母、数字、下划线和连字符')

const localized = (max: number) => z.object({
  zh: z.string().max(max),
  en: z.string().max(max)
}).strict()

const dateSchema = z.string().regex(/^\d{4}(-(0[1-9]|1[0-2]))?$/, '日期格式应为 YYYY 或 YYYY-MM')
const endDateSchema = z.union([dateSchema, z.literal('present')])

const urlSchema = z.union([
  z.literal(''),
  z.string().max(500).regex(/^https?:\/\/\S+$/, '链接必须以 http:// 或 https:// 开头')
])

export const MODULE_TYPES = [
  'basic',
  'education',
  'campus',
  'skills',
  'internship',
  'work',
  'project',
  'award',
  'certificate',
  'summary',
  'research',
  'custom'
] as const

export type ModuleType = typeof MODULE_TYPES[number]

/** 内置模块的默认标题（编辑器与预览按语言自动选用）。 */
export const BUILTIN_MODULE_TITLES: Record<ModuleType, { zh: string, en: string }> = {
  basic: { zh: '基本信息', en: 'Basic Info' },
  education: { zh: '教育经历', en: 'Education' },
  campus: { zh: '校园经历', en: 'Campus Experience' },
  skills: { zh: '专业技能', en: 'Skills' },
  internship: { zh: '实习经历', en: 'Internship' },
  work: { zh: '工作经历', en: 'Work Experience' },
  project: { zh: '项目经历', en: 'Projects' },
  award: { zh: '获奖经历', en: 'Awards' },
  certificate: { zh: '证书', en: 'Certificates' },
  summary: { zh: '自我评价', en: 'Summary' },
  research: { zh: '科研经历', en: 'Research' },
  custom: { zh: '自定义模块', en: 'Custom Section' }
}

const visible = z.boolean()

const basicInfoSchema = z.object({
  id: idSchema,
  name: localized(100),
  headline: localized(200),
  phone: z.string().max(40),
  email: z.union([z.literal(''), z.email().max(200)]),
  location: localized(100),
  website: urlSchema,
  links: z.array(z.object({
    id: idSchema,
    label: localized(80),
    url: z.string().max(500).regex(/^https?:\/\/\S+$/, '链接必须以 http:// 或 https:// 开头')
  }).strict()).max(10),
  avatarAssetId: z.uuid().nullable().optional()
}).strict()

export type BasicInfo = z.infer<typeof basicInfoSchema>

const educationItemSchema = z.object({
  id: idSchema,
  visible,
  school: localized(200),
  major: localized(200),
  degree: localized(100),
  startDate: dateSchema.optional(),
  endDate: endDateSchema.optional(),
  description: localized(20_000)
}).strict()

const experienceItemSchema = z.object({
  id: idSchema,
  visible,
  organization: localized(200),
  role: localized(200),
  startDate: dateSchema.optional(),
  endDate: endDateSchema.optional(),
  description: localized(20_000).describe('Markdown'),
  tags: z.array(z.string().max(40)).max(20)
}).strict()

const awardItemSchema = z.object({
  id: idSchema,
  visible,
  title: localized(200),
  issuer: localized(200),
  date: dateSchema.optional(),
  description: localized(20_000)
}).strict()

const skillItemSchema = z.object({
  id: idSchema,
  visible,
  category: localized(100),
  keywords: z.array(localized(80)).max(50),
  description: localized(4000)
}).strict()

const textItemSchema = z.object({
  id: idSchema,
  visible,
  heading: localized(200),
  content: localized(20_000)
}).strict()

function moduleOf<T extends ModuleType, I extends z.ZodType>(type: T, item: I, maxItems: number) {
  return z.object({
    id: idSchema,
    type: z.literal(type),
    title: localized(100),
    visible,
    items: z.array(item).max(maxItems)
  }).strict()
}

const MODULE_MAX_ITEMS = 100

export const resumeModuleSchema = z.discriminatedUnion('type', [
  moduleOf('basic', basicInfoSchema, 1),
  moduleOf('education', educationItemSchema, MODULE_MAX_ITEMS),
  moduleOf('campus', experienceItemSchema, MODULE_MAX_ITEMS),
  moduleOf('skills', skillItemSchema, MODULE_MAX_ITEMS),
  moduleOf('internship', experienceItemSchema, MODULE_MAX_ITEMS),
  moduleOf('work', experienceItemSchema, MODULE_MAX_ITEMS),
  moduleOf('project', experienceItemSchema, MODULE_MAX_ITEMS),
  moduleOf('award', awardItemSchema, MODULE_MAX_ITEMS),
  moduleOf('certificate', awardItemSchema, MODULE_MAX_ITEMS),
  moduleOf('summary', textItemSchema, MODULE_MAX_ITEMS),
  moduleOf('research', experienceItemSchema, MODULE_MAX_ITEMS),
  moduleOf('custom', textItemSchema, MODULE_MAX_ITEMS)
])

export type ResumeModule = z.infer<typeof resumeModuleSchema>

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, '颜色必须是 #RRGGBB')

const styleFields = {
  themeColor: hexColor,
  fontSize: z.number().min(9).max(20),
  headingFontSize: z.number().min(11).max(28),
  lineHeight: z.number().min(1.1).max(2.2),
  moduleGap: z.number().min(4).max(64),
  marginTop: z.number().min(12).max(80),
  marginRight: z.number().min(12).max(80),
  marginBottom: z.number().min(12).max(80),
  marginLeft: z.number().min(12).max(80),
  divider: z.boolean(),
  avatarScale: z.number().min(0.5).max(2),
  sidebarWidth: z.number().min(20).max(45),
  sidebarColor: hexColor
}

export const DEFAULT_STYLE = {
  themeColor: '#1677ff',
  fontSize: 14,
  headingFontSize: 16,
  lineHeight: 1.5,
  moduleGap: 24,
  marginTop: 36,
  marginRight: 36,
  marginBottom: 36,
  marginLeft: 36,
  divider: true,
  avatarScale: 1,
  sidebarWidth: 32,
  sidebarColor: '#2d4a7a'
} as const

export const resumeStyleSchema = z.object({
  themeColor: styleFields.themeColor.default(DEFAULT_STYLE.themeColor),
  fontSize: styleFields.fontSize.default(DEFAULT_STYLE.fontSize),
  headingFontSize: styleFields.headingFontSize.default(DEFAULT_STYLE.headingFontSize),
  lineHeight: styleFields.lineHeight.default(DEFAULT_STYLE.lineHeight),
  moduleGap: styleFields.moduleGap.default(DEFAULT_STYLE.moduleGap),
  marginTop: styleFields.marginTop.default(DEFAULT_STYLE.marginTop),
  marginRight: styleFields.marginRight.default(DEFAULT_STYLE.marginRight),
  marginBottom: styleFields.marginBottom.default(DEFAULT_STYLE.marginBottom),
  marginLeft: styleFields.marginLeft.default(DEFAULT_STYLE.marginLeft),
  divider: styleFields.divider.default(DEFAULT_STYLE.divider),
  avatarScale: styleFields.avatarScale.default(DEFAULT_STYLE.avatarScale),
  sidebarWidth: styleFields.sidebarWidth.default(DEFAULT_STYLE.sidebarWidth),
  sidebarColor: styleFields.sidebarColor.default(DEFAULT_STYLE.sidebarColor)
}).strict()

export type ResumeStyle = z.infer<typeof resumeStyleSchema>

/** 智能一页等只写入需要修改的字段，不补默认值。 */
export const resumeStyleOverrideSchema = z.object(styleFields).partial().strict()

export type ResumeStyleOverride = z.infer<typeof resumeStyleOverrideSchema>

export const resumeDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  template: resumeTemplateSchema,
  locales: z.array(resumeLocaleSchema).min(1).max(2),
  modules: z.array(resumeModuleSchema).max(30),
  style: resumeStyleSchema,
  styleOverrides: z.object({
    zh: resumeStyleOverrideSchema.optional(),
    en: resumeStyleOverrideSchema.optional()
  }).strict().optional()
}).strict().superRefine((document, context) => {
  if (new Set(document.locales).size !== document.locales.length) {
    context.addIssue({ code: 'custom', path: ['locales'], message: '语言不能重复' })
  }
  const moduleIds = new Set<string>()
  for (const [index, module] of document.modules.entries()) {
    if (moduleIds.has(module.id)) {
      context.addIssue({ code: 'custom', path: ['modules', index, 'id'], message: '模块 ID 重复' })
    }
    moduleIds.add(module.id)
    if (module.type === 'basic') continue
    const itemIds = new Set<string>()
    for (const [itemIndex, item] of module.items.entries()) {
      if (itemIds.has(item.id)) {
        context.addIssue({ code: 'custom', path: ['modules', index, 'items', itemIndex, 'id'], message: '条目 ID 重复' })
      }
      itemIds.add(item.id)
    }
  }
})

export type ResumeDocument = z.infer<typeof resumeDocumentSchema>

export const resumeTitleSchema = z.string().trim().min(1, '标题不能为空').max(100, '标题不能超过 100 个字符')

export type CreateResumeInput = z.infer<typeof createResumeSchema>

export const createResumeSchema = z.object({
  title: resumeTitleSchema.optional(),
  document: resumeDocumentSchema.optional(),
  templateId: z.uuid().optional(),
  copyResumeId: z.uuid().optional()
}).strict().refine(value => !(value.templateId && value.copyResumeId), {
  message: '不能同时指定模板和要复制的简历'
})

export const updateResumeSchema = z.object({
  title: resumeTitleSchema.optional(),
  document: resumeDocumentSchema.optional(),
  revision: z.number().int().min(1)
}).strict().refine(value => value.title !== undefined || value.document !== undefined, {
  message: '至少需要修改标题或正文'
})

export type UpdateResumeInput = z.infer<typeof updateResumeSchema>

export const SHARE_LOCALES = ['both', 'zh', 'en'] as const
export const shareLocaleSchema = z.enum(SHARE_LOCALES)
export type ShareLocale = z.infer<typeof shareLocaleSchema>

export const updateShareSchema = z.object({
  locale: shareLocaleSchema.default('both'),
  hideContact: z.boolean().default(false),
  enabled: z.boolean().default(true),
  expiresAt: z.union([z.iso.datetime({ offset: true }), z.null()]).optional()
}).strict()

export type UpdateShareInput = z.infer<typeof updateShareSchema>
