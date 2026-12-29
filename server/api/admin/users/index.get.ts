import { listUsers } from '../../../admin-service'
import { requireAdmin } from '../../../auth/session'
import { useServices } from '../../../services'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const query = getQuery(event)
  const search = typeof query.q === 'string' ? query.q.trim().slice(0, 100) : ''
  const page = Math.min(100_000, Math.max(1, Math.trunc(Number(query.page)) || 1))
  return listUsers((await useServices()).database, search, page)
})
