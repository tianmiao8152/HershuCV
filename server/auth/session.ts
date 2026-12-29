import { createError, type H3Event } from 'h3'
import { getAuth } from '../auth'

export interface SessionUser {
  id: string
  email: string
  name: string
  emailVerified: boolean
  image?: string | null
  role: 'user' | 'admin'
  disabled: boolean
  createdAt: Date
  updatedAt: Date
}

/** 读取当前登录用户；未登录或已禁用时返回 null。 */
export async function getSessionUser(event: H3Event): Promise<SessionUser | null> {
  const auth = await getAuth()
  const session = await auth.api.getSession({ headers: event.headers as unknown as Headers })
  if (!session) return null
  const user = session.user as unknown as SessionUser
  if (user.disabled) return null
  return user
}

export async function requireUser(event: H3Event): Promise<SessionUser> {
  const user = await getSessionUser(event)
  if (!user) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized', message: '请先登录' })
  }
  return user
}

export async function requireAdmin(event: H3Event): Promise<SessionUser> {
  const user = await requireUser(event)
  if (user.role !== 'admin') {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden', message: '需要管理员权限' })
  }
  return user
}
