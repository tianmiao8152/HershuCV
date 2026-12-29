// EdgeOne 沿用 node-server 预设，运行时无法可靠识别平台，因此在构建时固定部署目标
const deployTarget = process.env.npm_lifecycle_event === 'build:edgeone' ? 'edgeone' : 'server'

export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  devtools: { enabled: false },
  telemetry: false,
  modules: ['@nuxt/ui'],
  // 界面不加载远程字体（Google Fonts 在国内不可靠，构建时也不应联网取字体）
  ui: { fonts: false },
  css: ['~/assets/css/main.css'],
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
