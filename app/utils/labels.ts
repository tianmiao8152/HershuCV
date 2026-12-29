import type { ResumeTemplate } from '../../shared/schemas/resume'

export const TEMPLATE_NAMES: Record<ResumeTemplate, string> = {
  simple: '简洁',
  classic: '经典',
  modern: '现代',
  creative: '创意'
}

export const formatTime = (value: string | number | Date) => new Date(value).toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })
