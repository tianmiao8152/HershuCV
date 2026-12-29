import { updateTemplateSchema } from '../../../../shared/schemas/admin'
import { updateTemplate } from '../../../admin-service'
import { requireAdmin } from '../../../auth/session'
import { NotFoundError } from '../../../resume-service'
import { useServices } from '../../../services'
import { readBodyValidated, uuidParam } from '../../../utils/http'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const id = uuidParam(event)
  const input = await readBodyValidated(event, updateTemplateSchema)
  try {
    return { template: await updateTemplate((await useServices()).database, admin.id, id, input) }
  } catch (error) {
    if (error instanceof NotFoundError) throw createError({ statusCode: 404, statusMessage: 'Not Found', message: error.message })
    throw error
  }
})
