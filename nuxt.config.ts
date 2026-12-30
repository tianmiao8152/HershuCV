import { join } from 'node:path'
import { BRAND } from './shared/brand'

// EdgeOne 沿用 node-server 预设，运行时无法可靠识别平台，因此在构建时固定部署目标
const deployTarget = process.env.npm_lifecycle_event === 'build:edgeone' ? 'edgeone' : 'server'

/** 依赖登录状态或浏览器存储的页面只在客户端渲染；首页、模板页和分享页使用服务端渲染。 */
const clientOnly = ['/editor/**', '/print/**', '/resumes', '/login', '/settings', '/admin', '/admin/**']

export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  devtools: { enabled: false },
  telemetry: false,
  modules: ['@nuxt/ui'],
  // 界面不加载远程字体（Google Fonts 在国内不可靠，构建时也不应联网取字体）；简历字体随应用自托管
  ui: { fonts: false, colorMode: false },
  // 图标全部来自本地图标包，不请求外部图标服务
  icon: { fallbackToApi: false, clientBundle: { scan: true } },
  css: ['~/assets/css/main.css'],
  routeRules: {
    '/**': {
      headers: {
        'x-content-type-options': 'nosniff',
        'x-frame-options': 'DENY',
        'content-security-policy': "frame-ancestors 'none'; object-src 'none'; base-uri 'self'"
      }
    },
    ...Object.fromEntries(clientOnly.map(path => [path, { ssr: false }])),
    '/s/**': { headers: { 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer' } }
  },
  // 访问统计默认关闭；运行时由 NUXT_PUBLIC_CLARITY_PROJECT_ID 设置
  runtimeConfig: { public: { clarityProjectId: '' } },
  nitro: {
    replace: { __DEPLOY_TARGET__: JSON.stringify(deployTarget) }
  },
  hooks: {
    'nitro:init'(nitro) {
      if (deployTarget !== 'edgeone') return
      // EdgeOne 会改写输出目录，因此在构建完成后按实际目录处理
      nitro.hooks.hook('compiled', async () => {
        const { copyLinks } = await import('./scripts/copy-links.mjs')
        const count = await copyLinks(join(nitro.options.output.serverDir, 'node_modules'))
        nitro.logger.info(`已将 ${count} 个目录链接替换为真实文件`)
      })
    }
  },
  app: {
    head: {
      htmlAttrs: { lang: 'zh-CN' },
      // 启用 Clarity 时默认遮罩全部内容（包括弹窗和提示），只在布局中放行公开页面的正文
      bodyAttrs: { 'data-clarity-mask': 'true' },
      title: BRAND.title,
      // 分享图需要完整网址，在 app.vue 中按站点地址生成
      meta: [
        { name: 'description', content: BRAND.description },
        { name: 'application-name', content: BRAND.name },
        { name: 'apple-mobile-web-app-title', content: BRAND.shortName },
        { name: 'theme-color', content: '#0078d4' },
        { property: 'og:type', content: 'website' },
        { property: 'og:locale', content: 'zh_CN' },
        { property: 'og:site_name', content: BRAND.name },
        { property: 'og:title', content: BRAND.title },
        { property: 'og:description', content: BRAND.description },
        { name: 'twitter:card', content: 'summary_large_image' }
      ],
      link: [
        { rel: 'icon', href: '/favicon.ico', sizes: '32x32' },
        { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
        { rel: 'manifest', href: '/site.webmanifest' }
      ]
    }
  }
})
