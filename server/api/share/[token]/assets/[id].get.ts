import { getSharedAsset } from '../../../../resume-service'
import { useServices } from '../../../../services'
import { uuidParam } from '../../../../utils/http'

/** 分享页头像：只返回该分享可见内容实际引用、且属于简历所有者的文件。 */
export default defineEventHandler(async (event) => {
  const id = uuidParam(event)
  const token = getRouterParam(event, 'token') ?? ''
  const { database, storage } = await useServices()
  const row = await getSharedAsset(database, token, id)
  const body = row && await storage.get(row.key)
  if (!row || !body) throw createError({ statusCode: 404, statusMessage: 'Not Found', message: '文件不存在' })
  setHeader(event, 'content-type', row.contentType)
  setHeader(event, 'cache-control', 'no-store')
  setHeader(event, 'x-content-type-options', 'nosniff')
  setHeader(event, 'x-robots-tag', 'noindex, nofollow')
  return body
})
