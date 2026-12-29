// EdgeOne 沿用 node-server 预设，运行时无法可靠识别平台，因此在构建时固定部署目标
const deployTarget = process.env.npm_lifecycle_event === 'build:edgeone' ? 'edgeone' : 'server'

export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  devtools: { enabled: false },
  telemetry: false,
  nitro: {
    replace: { __DEPLOY_TARGET__: JSON.stringify(deployTarget) }
  },
  app: {
    head: {
      htmlAttrs: { lang: 'zh-CN' },
      title: 'HershuCV'
    }
  }
})
