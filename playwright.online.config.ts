import { defineConfig } from '@playwright/test'

// 线上冒烟测试，用法见 docs/公共服务部署.md
export default defineConfig({
  testDir: 'tests/online',
  timeout: 180_000,
  expect: { timeout: 20_000 },
  workers: 1,
  retries: 0,
  reporter: 'list',
  // 失败截图可能含账号内容，只保存在被忽略的目录
  outputDir: '.data/online-results',
  use: {
    baseURL: process.env.SMOKE_URL,
    channel: process.env.PLAYWRIGHT_CHANNEL,
    locale: 'zh-CN',
    screenshot: 'only-on-failure'
  }
})
