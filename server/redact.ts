/**
 * 去掉数据库错误中的查询参数和冲突值，它们可能含邮箱、会话令牌或简历内容。
 * 直接修改传入的错误，以便随后打印的日志也不含这些内容。
 */
export function redactQueryError<T>(error: T): T {
  let current: unknown = error
  for (let depth = 0; depth < 8 && current instanceof Error; depth++) {
    const item = current as Error & { params?: unknown, detail?: unknown }
    const { message } = item
    const end = message.startsWith('Failed query:') ? message.indexOf('\nparams:') : -1
    if (end >= 0) {
      const { stack } = item
      item.message = message.slice(0, end)
      if (stack) item.stack = stack.replace(message, () => item.message)
    }
    delete item.params
    delete item.detail
    current = item.cause
  }
  return error
}
