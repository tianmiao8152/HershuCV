import { requireUser } from '../../auth/session'
import { deleteOwnedResume, NotFoundError } from '../../resume-service'
import { useServices } from '../../services'
import { uuidParam } from '../../utils/http'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = uuidParam(event)
  const { database } = await useServices()
  try {
    await deleteOwnedResume(database, user.id, id)
    setResponseStatus(event, 204)
    return null
  } catch (error) {
    if (error instanceof NotFoundError) throw createError({ statusCode: 404, statusMessage: 'Not Found', message: error.message })
    throw error
  }
})
