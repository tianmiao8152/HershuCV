import { toWebRequest } from 'h3'
import { getAuth } from '../auth'
import { CLIENT_IP_HEADER, clientIp } from '../client-ip'
import { useServices } from '../services'

/** 把 /api/auth/** 交给 Better Auth 处理（含登录、注册、邮箱验证、OAuth 回调等）。 */
export default defineEventHandler(async (event) => {
  if (!event.path.startsWith('/api/auth/')) return
  const auth = await getAuth()
  const { config } = await useServices()

  const request = toWebRequest(event)
  const headers = new Headers(request.headers)
  headers.delete(CLIENT_IP_HEADER)
  const ip = clientIp(event, config.trustedIpHeader)
  if (ip) headers.set(CLIENT_IP_HEADER, ip)
  return auth.handler(new Request(request, { headers }))
})
