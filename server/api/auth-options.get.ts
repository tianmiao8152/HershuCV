import { isAdminMissing, isRegistrationOpen } from '../registration'
import { useServices } from '../services'
import { getSiteSettings } from '../site-settings'

/** 登录页据此决定显示哪些入口；只返回可公开的开关和名称。 */
export default defineEventHandler(async () => {
  const { config: { auth, smtp }, database } = await useServices()
  const registration = isRegistrationOpen(auth, await getSiteSettings(database))
  return {
    registration,
    /** 注册已关闭，但管理员账号还没有创建 */
    adminRegistration: !registration && await isAdminMissing(database, auth),
    emailVerification: auth.requireEmailVerification,
    passwordReset: !!smtp,
    github: !!auth.github,
    oauth: auth.oauth ? { providerId: auth.oauth.providerId, name: auth.oauth.name } : null
  }
})
