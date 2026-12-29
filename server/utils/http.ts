import { createError, getHeader, getRouterParam, readBody, type H3Event } from 'h3'
import type { z } from 'zod'

const MAX_JSON_BYTES = 1024 * 1024

/** 读取请求体前按 Content-Length 拦截；缺少长度时拒绝，避免无上限缓存到内存。 */
export function limitBodySize(event: H3Event, maxBytes: number, message: string) {
  const length = getHeader(event, 'content-length')
  if (length === undefined) {
    throw createError({ statusCode: 411, statusMessage: 'Length Required', message: '请求缺少 Content-Length' })
  }
  if (!(Number(length) <= maxBytes)) {
    throw createError({ statusCode: 413, statusMessage: 'Payload Too Large', message })
  }
}

/** 读取并校验 JSON 请求体；失败返回 400 与可读的错误列表，不泄露内部细节。 */
export async function readBodyValidated<S extends z.ZodType>(
  event: H3Event,
  schema: S,
  maxBytes = MAX_JSON_BYTES,
  tooLarge = '提交的内容不能超过 1MB'
): Promise<z.infer<S>> {
  limitBodySize(event, maxBytes, tooLarge)
  let raw: unknown
  try {
    raw = await readBody(event)
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: '请求体不是合法的 JSON' })
  }
  const result = schema.safeParse(raw)
  if (!result.success) {
    const issues = result.error.issues.slice(0, 8).map(issue => ({
      path: issue.path.join('.') || '(root)',
      message: issue.message
    }))
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: `提交的数据不合法：${issues[0]?.path ?? ''} ${issues[0]?.message ?? ''}`.trim(),
      data: { issues }
    })
  }
  return result.data
}

export function uuidParam(event: H3Event, name = 'id'): string {
  const value = getRouterParam(event, name)
  if (!value || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw createError({ statusCode: 404, statusMessage: 'Not Found', message: '资源不存在' })
  }
  return value
}
