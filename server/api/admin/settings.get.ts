import { requireAdmin } from '../../auth/session'
import { useServices } from '../../services'
import { isRegistrationOpen } from '../../registration'
import { getSiteSettings } from '../../site-settings'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const { config, database } = await useServices()
  const settings = await getSiteSettings(database)
  return {
    settings: { ...settings, allowRegistration: isRegistrationOpen(config.auth, settings) },
    registrationLocked: config.auth.allowRegistration === false
  }
})
