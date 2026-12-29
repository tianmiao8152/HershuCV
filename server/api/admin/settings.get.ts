import { requireAdmin } from '../../auth/session'
import { useServices } from '../../services'
import { getSiteSettings } from '../../site-settings'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const { config, database } = await useServices()
  return { settings: await getSiteSettings(database), registrationLocked: !config.auth.allowRegistration }
})
