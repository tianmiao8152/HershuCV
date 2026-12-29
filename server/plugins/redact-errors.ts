import { redactQueryError } from '../redact'

/** 错误钩子在 Nitro 打印未处理的错误之前执行。 */
export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('error', (error) => {
    redactQueryError(error)
  })
})
