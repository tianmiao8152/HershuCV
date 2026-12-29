import { deleteTemplate } from '../../../admin-service'
import { requireAdmin } from '../../../auth/session'
import { NotFoundError } from '../../../resume-service'
import { useServices } from '../../../services'
import { uuidParam } from '../../../utils/http'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const id = uuidParam(event)
  try {
    await deleteTemplate((await useServices()).database, admin.id, id)
    return { ok: true }
  } catch (error) {
    if (error instanceof NotFoundError) throw createError({ statusCode: 404, statusMessage: 'Not Found', message: error.message })
    throw error
  }
})
