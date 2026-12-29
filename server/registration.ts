import { eq, sql } from 'drizzle-orm'
import type { AuthConfig } from './config'
import type { Database } from './database/client'
import { user } from './database/schema'
import { getSiteSettings, type StoredSiteSettings } from './site-settings'

const normalize = (email: unknown) => typeof email === 'string' ? email.trim().toLowerCase() : ''

/** 未设置 ADMIN_EMAIL 时恒为 false，空邮箱不会被当成管理员。 */
export function isAdminEmail(auth: Pick<AuthConfig, 'adminEmail'>, email: unknown): boolean {
  const admin = normalize(auth.adminEmail)
  return admin !== '' && normalize(email) === admin
}

/** 环境变量为 false 时锁定关闭；否则以后台设置为准，后台没有设置过时取环境变量，默认关闭。 */
export function isRegistrationOpen(auth: Pick<AuthConfig, 'allowRegistration'>, settings: Pick<StoredSiteSettings, 'allowRegistration'>): boolean {
  if (auth.allowRegistration === false) return false
  return settings.allowRegistration ?? auth.allowRegistration ?? false
}

/** ownsEmail：邮箱注册由后续的验证邮件确认；第三方登录必须由对方声明邮箱已验证，否则可冒用管理员邮箱。 */
export async function canRegister(database: Database, auth: AuthConfig, email: unknown, ownsEmail: boolean): Promise<boolean> {
  if (ownsEmail && isAdminEmail(auth, email)) return true
  return isRegistrationOpen(auth, await getSiteSettings(database))
}

/** 关闭注册时，登录页只在管理员账号尚未创建时显示管理员注册入口。 */
export async function isAdminMissing(database: Database, auth: AuthConfig): Promise<boolean> {
  if (!auth.adminEmail) return false
  const rows = await database.orm.select({ id: user.id }).from(user)
    .where(eq(sql`lower(${user.email})`, normalize(auth.adminEmail))).limit(1)
  return rows.length === 0
}
