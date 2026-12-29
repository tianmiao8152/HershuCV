import { createError } from 'h3'
import { createResumeSchema } from '../../../shared/schemas/resume'
import { requireUser } from '../../auth/session'
import { consumeRateLimit } from '../../rate-limit'
import { createResumeFor, LimitError, NotFoundError } from '../../resume-service'
import { useServices } from '../../services'
import { readBodyValidated } from '../../utils/http'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const input = await readBodyValidated(event, createResumeSchema)
  const { database } = await useServices()

  const limit = await consumeRateLimit(database, `resume-create:${user.id}`, 60, 3600)
  if (!limit.allowed) {
    setHeader(event, 'retry-after', limit.retryAfterSeconds)
    throw createError({ statusCode: 429, statusMessage: 'Too Many Requests', message: '创建简历过于频繁，请稍后再试' })
  }

  try {
    const created = await createResumeFor(database, user.id, input)
    setResponseStatus(event, 201)
    return { resume: created }
  } catch (error) {
    if (error instanceof NotFoundError) {
      throw createError({ statusCode: 404, statusMessage: 'Not Found', message: error.message })
    }
    if (error instanceof LimitError) {
      throw createError({ statusCode: 409, statusMessage: 'Conflict', message: error.message })
    }
    throw error
  }
})
