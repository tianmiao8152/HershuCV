import { z } from 'zod'
import { resumeDocumentSchema } from './resume'

export const siteSettingsSchema = z.object({
  /** 与 AUTH_ALLOW_REGISTRATION 同时为 true 时才开放注册 */
  allowRegistration: z.boolean(),
  announcement: z.string().trim().max(500)
}).strict()

export type SiteSettings = z.infer<typeof siteSettingsSchema>

export const DEFAULT_SITE_SETTINGS: SiteSettings = { allowRegistration: true, announcement: '' }

export const updateUserSchema = z.object({
  role: z.enum(['user', 'admin']).optional(),
  disabled: z.boolean().optional()
}).strict().refine(value => value.role !== undefined || value.disabled !== undefined, { message: '没有要修改的内容' })

const templateFields = {
  title: z.string().trim().min(1, '标题不能为空').max(100),
  description: z.string().trim().max(300),
  tags: z.array(z.string().trim().min(1).max(20)).max(10),
  published: z.boolean(),
  sortOrder: z.number().int().min(-10_000).max(10_000)
}

export const createTemplateSchema = z.object({
  title: templateFields.title,
  description: templateFields.description.default(''),
  tags: templateFields.tags.default([]),
  published: templateFields.published.default(false),
  sortOrder: templateFields.sortOrder.default(0),
  document: resumeDocumentSchema
}).strict()

export const updateTemplateSchema = z.object({ ...templateFields, document: resumeDocumentSchema })
  .partial().strict()
  .refine(value => Object.keys(value).length > 0, { message: '没有要修改的内容' })
