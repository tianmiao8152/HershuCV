import { useServices } from '../services'
import { getSiteSettings } from '../site-settings'

/** 所有访客可见的站点信息。 */
export default defineEventHandler(async () => {
  const { announcement } = await getSiteSettings((await useServices()).database)
  return { announcement }
})
