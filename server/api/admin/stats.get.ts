import { getStats } from '../../admin-service'
import { requireAdmin } from '../../auth/session'
import { useServices } from '../../services'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  return getStats((await useServices()).database)
})
