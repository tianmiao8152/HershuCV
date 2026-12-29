import { eq } from 'drizzle-orm'
import { DEFAULT_SITE_SETTINGS, siteSettingsSchema, type SiteSettings } from '../shared/schemas/admin'
import type { Database } from './database/client'
import { appSetting } from './database/schema'

export const SITE_KEY = 'site'

export async function getSiteSettings(database: Database): Promise<SiteSettings> {
  const [row] = await database.orm.select().from(appSetting).where(eq(appSetting.key, SITE_KEY))
  const parsed = siteSettingsSchema.safeParse(row?.value)
  return parsed.success ? parsed.data : { ...DEFAULT_SITE_SETTINGS }
}
