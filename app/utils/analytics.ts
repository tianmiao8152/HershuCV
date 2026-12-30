/** 只有这些不含个人信息的公开页面会加载 Clarity；新增页面默认不加载。 */
const ANALYTICS_PAGES = ['/', '/templates', '/privacy']

export function isAnalyticsPage(path: string): boolean {
  return ANALYTICS_PAGES.includes(path.replace(/\/+$/, '') || '/')
}
