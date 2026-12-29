import { listAllTemplates } from '../../../admin-service'
import { requireAdmin } from '../../../auth/session'
import { useServices } from '../../../services'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  return { items: await listAllTemplates((await useServices()).database) }
})
