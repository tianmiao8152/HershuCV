/** 仅用于客户端渲染的页面；真正的权限由接口检查。 */
export default defineNuxtRouteMiddleware(async (to) => {
  if (import.meta.server) return
  const user = await useAccount().ensure()
  if (!user) return navigateTo({ path: '/login', query: { redirect: to.fullPath } })
  if (to.path.startsWith('/admin') && user.role !== 'admin') {
    return abortNavigation(createError({ statusCode: 403, message: '需要管理员权限' }))
  }
})
