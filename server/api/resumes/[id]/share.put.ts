import { updateShareSchema } from '../../../../shared/schemas/resume'
import { requireUser } from '../../../auth/session'
import { NotFoundError, upsertShare } from '../../../resume-service'
import { useServices } from '../../../services'
import { readBodyValidated, uuidParam } from '../../../utils/http'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = uuidParam(event)
  const input = await readBodyValidated(event, updateShareSchema)
  const { database } = await useServices()
  try {
    const share = await upsertShare(database, user.id, id, input)
    return {
      share: {
        token: share.token,
        url: `/s/${share.token}`,
        locale: share.locale,
        hideContact: share.hideContact,
        enabled: share.enabled,
        expiresAt: share.expiresAt
      }
    }
  } catch (error) {
    if (error instanceof NotFoundError) throw createError({ statusCode: 404, statusMessage: 'Not Found', message: error.message })
    throw error
  }
})
