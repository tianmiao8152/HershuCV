import { getShareByToken } from '../../resume-service'
import { useServices } from '../../services'

const TOKEN = /^[A-Za-z0-9_-]{16,64}$/

/** 公开分享：只返回启用且未过期的简历，隐藏字段由服务端先去除。 */
export default defineEventHandler(async (event) => {
  setHeader(event, 'cache-control', 'no-store')
  setHeader(event, 'x-robots-tag', 'noindex, nofollow')
  const token = getRouterParam(event, 'token') ?? ''
  if (!TOKEN.test(token)) {
    throw createError({ statusCode: 404, statusMessage: 'Not Found', message: '分享链接不存在或已关闭' })
  }
  const { database } = await useServices()
  const share = await getShareByToken(database, token)
  if (!share) {
    throw createError({ statusCode: 404, statusMessage: 'Not Found', message: '分享链接不存在或已关闭' })
  }
  return share.content
})
