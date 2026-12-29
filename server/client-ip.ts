import type { H3Event } from 'h3'

export const CLIENT_IP_HEADER = 'x-hershucv-client-ip'

/**
 * 默认使用连接的对端地址。只有配置了 TRUSTED_IP_HEADER 才读取代理写入的请求头，
 * 并取最后一段（离本服务最近的代理追加的值），避免客户端伪造。
 */
export function clientIp(event: H3Event, trustedHeader?: string): string | undefined {
  if (trustedHeader) {
    const forwarded = event.headers.get(trustedHeader)?.split(',').at(-1)?.trim()
    if (forwarded) return forwarded
  }
  return event.node.req.socket?.remoteAddress
}
