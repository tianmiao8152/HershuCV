import { siteSettingsSchema } from '../../../shared/schemas/admin'
import { saveSiteSettings } from '../../admin-service'
import { requireAdmin } from '../../auth/session'
import { useServices } from '../../services'
import { readBodyValidated } from '../../utils/http'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const settings = await readBodyValidated(event, siteSettingsSchema)
  await saveSiteSettings((await useServices()).database, admin.id, settings)
  return { settings }
})
