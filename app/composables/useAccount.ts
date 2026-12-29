import { clearBackups } from '~/utils/drafts'

export interface AccountUser {
  id: string
  name: string
  email: string
  role: 'user' | 'admin'
}

const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: '邮箱或密码不正确',
  INVALID_PASSWORD: '密码不正确',
  INVALID_EMAIL: '邮箱格式不正确',
  EMAIL_NOT_VERIFIED: '邮箱尚未验证，请先点击验证邮件中的链接',
  USER_ALREADY_EXISTS: '该邮箱已注册，请直接登录',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: '该邮箱已注册，请直接登录',
  PASSWORD_TOO_SHORT: '密码至少 8 位',
  PASSWORD_TOO_LONG: '密码不能超过 128 位',
  INVALID_TOKEN: '链接无效或已过期，请重新申请',
  TOKEN_EXPIRED: '链接已过期，请重新申请',
  SESSION_EXPIRED: '为了安全，请重新登录后再操作',
  SESSION_NOT_FRESH: '为了安全，请重新登录后再操作',
  EMAIL_PASSWORD_SIGN_UP_DISABLED: '本站暂未开放注册',
  EMAIL_AND_PASSWORD_SIGN_UP_IS_NOT_ENABLED: '本站暂未开放注册'
}

/** 认证接口返回英文说明，这里换成中文。 */
export function authErrorText(error: unknown): string {
  const { statusCode, data } = error as { statusCode?: number, data?: { code?: string, message?: string } }
  if (statusCode === 429) return '操作太频繁，请稍后再试'
  if (data?.code && MESSAGES[data.code]) return MESSAGES[data.code]!
  if (data?.message && /[\u4E00-\u9FFF]/.test(data.message)) return data.message
  return statusCode ? '操作失败，请稍后再试' : '网络连接失败，请检查网络'
}

/** 当前登录用户。只在浏览器中读取，服务端渲染的页面不含个人信息。 */
export function useAccount() {
  const user = useState<AccountUser | null>('account-user', () => null)
  const loaded = useState('account-loaded', () => false)

  async function refresh() {
    const session = await $fetch<{ user: AccountUser } | null>('/api/auth/get-session')
    user.value = session?.user ?? null
    loaded.value = true
    return user.value
  }

  /** 首次使用时读取一次；网络失败按未登录处理，不影响本地编辑。 */
  async function ensure() {
    if (!loaded.value) await refresh().catch(() => undefined)
    return user.value
  }

  async function signOut() {
    await $fetch('/api/auth/sign-out', { method: 'POST', body: {} })
    // 共用电脑时不留下上一个账号的内容
    await clearBackups().catch(() => undefined)
    user.value = null
  }

  return { user, loaded, refresh, ensure, signOut }
}

/** 只允许站内路径，避免登录后跳转到外部网站。 */
export function safeRedirect(value: unknown, fallback = '/resumes'): string {
  return typeof value === 'string' && /^\/(?![/\\])/.test(value) ? value : fallback
}
