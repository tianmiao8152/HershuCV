import { requireUser } from '../../auth/session'
import { listResumes } from '../../resume-service'
import { useServices } from '../../services'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { database } = await useServices()
  return { items: await listResumes(database, user.id) }
})
