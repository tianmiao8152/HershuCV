import { useServices } from '../services'
import { getSiteSettings } from '../site-settings'

/** 登录页据此决定显示哪些入口；只返回可公开的开关和名称。 */
export default defineEventHandler(async () => {
  const { config: { auth, smtp }, database } = await useServices()
  return {
    registration: auth.allowRegistration && (await getSiteSettings(database)).allowRegistration,
    emailVerification: auth.requireEmailVerification,
    passwordReset: !!smtp,
    github: !!auth.github,
    oauth: auth.oauth ? { providerId: auth.oauth.providerId, name: auth.oauth.name } : null
  }
})
