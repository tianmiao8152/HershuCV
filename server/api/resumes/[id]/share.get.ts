import { eq } from 'drizzle-orm'
import { requireUser } from '../../../auth/session'
import { resumeShare } from '../../../database/schema'
import { getOwnedResume, NotFoundError } from '../../../resume-service'
import { useServices } from '../../../services'
import { uuidParam } from '../../../utils/http'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = uuidParam(event)
  const { database } = await useServices()
  try {
    await getOwnedResume(database, user.id, id)
  } catch (error) {
    if (error instanceof NotFoundError) throw createError({ statusCode: 404, statusMessage: 'Not Found', message: error.message })
    throw error
  }
  const [share] = await database.orm
    .select({
      token: resumeShare.token,
      locale: resumeShare.locale,
      hideContact: resumeShare.hideContact,
      enabled: resumeShare.enabled,
      expiresAt: resumeShare.expiresAt
    })
    .from(resumeShare)
    .where(eq(resumeShare.resumeId, id))
  return { share: share ?? null }
})
