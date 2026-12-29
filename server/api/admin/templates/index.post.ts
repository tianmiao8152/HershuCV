import { createTemplateSchema } from '../../../../shared/schemas/admin'
import { createTemplate } from '../../../admin-service'
import { requireAdmin } from '../../../auth/session'
import { useServices } from '../../../services'
import { readBodyValidated } from '../../../utils/http'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const input = await readBodyValidated(event, createTemplateSchema)
  const created = await createTemplate((await useServices()).database, admin.id, input)
  setResponseStatus(event, 201)
  return { template: created }
})
