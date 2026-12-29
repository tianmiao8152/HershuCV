import { and, eq } from 'drizzle-orm'
import { requireUser } from '../../auth/session'
import { asset } from '../../database/schema'
import { useServices } from '../../services'
import { uuidParam } from '../../utils/http'

/** 只有所有者可以读取自己上传的文件。 */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = uuidParam(event)
  const { database, storage } = await useServices()
  const [row] = await database.orm
    .select()
    .from(asset)
    .where(and(eq(asset.id, id), eq(asset.userId, user.id)))
  if (!row) throw createError({ statusCode: 404, statusMessage: 'Not Found', message: '文件不存在' })
  const body = await storage.get(row.key)
  if (!body) throw createError({ statusCode: 404, statusMessage: 'Not Found', message: '文件不存在' })
  setHeader(event, 'content-type', row.contentType)
  setHeader(event, 'content-length', body.byteLength)
  setHeader(event, 'cache-control', 'private, max-age=3600')
  setHeader(event, 'x-content-type-options', 'nosniff')
  return body
})
