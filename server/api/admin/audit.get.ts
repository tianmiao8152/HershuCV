import { listAudit } from '../../admin-service'
import { requireAdmin } from '../../auth/session'
import { useServices } from '../../services'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  return { items: await listAudit((await useServices()).database) }
})
