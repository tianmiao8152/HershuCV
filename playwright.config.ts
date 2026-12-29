import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  workers: 1,
  use: {
    // 本机可设 PLAYWRIGHT_CHANNEL=msedge 使用已安装的 Edge
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined
  }
})
