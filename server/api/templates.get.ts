import { listPublishedTemplates } from '../resume-service'
import { useServices } from '../services'

export default defineEventHandler(async () => {
  const { database } = await useServices()
  return { items: await listPublishedTemplates(database) }
})
