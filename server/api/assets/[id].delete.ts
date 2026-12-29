import { and, eq } from 'drizzle-orm'
import { requireUser } from '../../auth/session'
import { asset } from '../../database/schema'
import { useServices } from '../../services'
import { uuidParam } from '../../utils/http'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = uuidParam(event)
  const { database, storage } = await useServices()
  const [row] = await database.orm
    .select()
    .from(asset)
    .where(and(eq(asset.id, id), eq(asset.userId, user.id)))
  if (!row) throw createError({ statusCode: 404, statusMessage: 'Not Found', message: '文件不存在' })
  await storage.delete(row.key)
  await database.orm.delete(asset).where(and(eq(asset.id, id), eq(asset.userId, user.id)))
  setResponseStatus(event, 204)
  return null
})
