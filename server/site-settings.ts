import { eq } from 'drizzle-orm'
import { siteSettingsSchema, type SiteSettings } from '../shared/schemas/admin'
import type { Database } from './database/client'
import { appSetting } from './database/schema'

export const SITE_KEY = 'site'

/** 管理员没有保存过注册开关时，allowRegistration 为空。 */
export type StoredSiteSettings = Partial<Pick<SiteSettings, 'allowRegistration'>> & Omit<SiteSettings, 'allowRegistration'>

const storedSchema = siteSettingsSchema.partial({ allowRegistration: true })

export async function getSiteSettings(database: Database): Promise<StoredSiteSettings> {
  const [row] = await database.orm.select().from(appSetting).where(eq(appSetting.key, SITE_KEY))
  const parsed = storedSchema.safeParse(row?.value)
  return parsed.success ? parsed.data : { announcement: '' }
}
