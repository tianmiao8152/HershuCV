import { updateResumeSchema } from '../../../shared/schemas/resume'
import { requireUser } from '../../auth/session'
import { ConflictError, NotFoundError, updateOwnedResume } from '../../resume-service'
import { useServices } from '../../services'
import { readBodyValidated, uuidParam } from '../../utils/http'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = uuidParam(event)
  const input = await readBodyValidated(event, updateResumeSchema)
  const { database } = await useServices()
  try {
    return { resume: await updateOwnedResume(database, user.id, id, input) }
  } catch (error) {
    if (error instanceof NotFoundError) throw createError({ statusCode: 404, statusMessage: 'Not Found', message: error.message })
    if (error instanceof ConflictError) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Conflict',
        message: '简历已在其他位置更新，请选择保留哪一份',
        data: { current: { id: error.current.id, title: error.current.title, revision: error.current.revision, document: error.current.document, updatedAt: error.current.updatedAt } }
      })
    }
    throw error
  }
})
