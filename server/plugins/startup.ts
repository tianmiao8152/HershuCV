import { deployTarget } from '../deploy-target'
import { closeServices, describeStartupError, useServices } from '../services'

export default defineNitroPlugin((nitroApp) => {
  if (import.meta.prerender) return
  nitroApp.hooks.hook('close', closeServices)

  useServices().catch((error) => {
    console.error(`[startup] ${describeStartupError(error)}`)
    // 常驻服务直接退出；Serverless 无法"退出"，由接口返回 503
    if (deployTarget !== 'edgeone') process.exit(1)
  })
})
