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
  // Better Auth 只接受网址里的验证令牌，会留在访问日志中；页面改用 POST 提交，在进程内转换
  const url = new URL(request.url)
  if (request.method === 'POST' && url.pathname === '/api/auth/verify-email') {
    const body = await request.json().catch(() => null) as { token?: unknown } | null
    url.search = ''
    url.searchParams.set('token', typeof body?.token === 'string' ? body.token : '')
    headers.delete('content-length')
    headers.delete('content-type')
    return auth.handler(new Request(url, { headers }))
  }
  return auth.handler(new Request(request, { headers }))
})
