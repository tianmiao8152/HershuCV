type Clarity = ((...args: unknown[]) => void) & { q?: unknown[] }

/**
 * 访问统计（Microsoft Clarity），只在配置了项目 ID 的站点启用。
 *
 * Clarity 的遮罩不包括网址、页面标题和 aria-label，它们可能含有分享令牌或简历标题；它还会跟随站内跳转自动继续记录。
 * 因此只在公开页面加载，进入其他页面时整页跳转，使脚本不会存在于含个人信息的页面。
 */
export default defineNuxtPlugin(() => {
  const id = useRuntimeConfig().public.clarityProjectId
  // 从其他页面站内跳转过来时也不加载，避免带上之前页面的信息
  if (!id || !isAnalyticsPage(window.location.pathname)) return

  const router = useRouter()
  router.beforeEach((to) => {
    if (isAnalyticsPage(to.path)) return
    window.location.assign(router.resolve(to.fullPath).href)
    return false
  })

  const target = window as typeof window & { clarity?: Clarity }
  const queue: Clarity = (...args) => {
    (queue.q ??= []).push(args)
  }
  target.clarity ??= queue
  const script = document.createElement('script')
  script.async = true
  script.src = `https://www.clarity.ms/tag/${encodeURIComponent(id)}`
  document.head.append(script)
})
