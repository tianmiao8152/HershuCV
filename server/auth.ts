import { randomBytes } from 'node:crypto'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { betterAuth } from 'better-auth'
import { genericOAuth } from 'better-auth/plugins'
import { eq } from 'drizzle-orm'
import { CLIENT_IP_HEADER } from './client-ip'
import * as schema from './database/schema'
import { consumeRateLimit } from './rate-limit'
import { redactQueryError } from './redact'
import { canRegister, isAdminEmail } from './registration'
import { useServices, type Services } from './services'

const SECRET_KEY = 'auth_secret'

/** 优先使用 AUTH_SECRET；未配置时在数据库里保存一份随机密钥，保证零配置也能启动且重启后会话仍有效。 */
async function resolveSecret(services: Services): Promise<string> {
  if (services.config.auth.secret) return services.config.auth.secret
  const { orm } = services.database
  const read = async () => {
    const [row] = await orm.select().from(schema.appSetting).where(eq(schema.appSetting.key, SECRET_KEY))
    return typeof row?.value === 'string' && row.value.length >= 32 ? row.value : undefined
  }
  const existing = await read()
  if (existing) return existing
  await orm.insert(schema.appSetting)
    .values({ key: SECRET_KEY, value: randomBytes(48).toString('base64url') })
    .onConflictDoNothing()
  const stored = await read()
  if (!stored) throw new Error('无法初始化认证密钥')
  return stored
}

/** 令牌放在 # 之后，不会发给服务器，也就不会进入平台或反向代理的访问日志。 */
function pageLink(url: string, kind: 'verify' | 'reset', token: string) {
  const page = new URL('/login', url)
  const redirect = new URL(url).searchParams.get('callbackURL')
  if (kind === 'verify' && redirect) page.searchParams.set('redirect', redirect)
  page.hash = `${kind}=${encodeURIComponent(token)}`
  return page.href
}

function buildAuth(services: Services, secret: string) {
  const { config, database, mailer, storage } = services
  const { auth } = config
  const orm = database.orm

  async function limitMail(kind: 'verify' | 'reset', email: string) {
    const result = await consumeRateLimit(database, `mail:${kind}:${email.toLowerCase()}`, 5, 3600)
    if (!result.allowed) {
      throw new APIError('TOO_MANY_REQUESTS', { message: `发送太频繁，请 ${Math.ceil(result.retryAfterSeconds / 60)} 分钟后再试` })
    }
  }

  function requireMailer() {
    if (!mailer) throw new APIError('SERVICE_UNAVAILABLE', { message: '未配置邮件服务，无法发送邮件' })
    return mailer
  }

  const EMAIL_SIGN_UP = '/sign-up/email'

  async function requireRegistration(email: unknown, ownsEmail: boolean) {
    if (!await canRegister(database, auth, email, ownsEmail)) {
      throw new APIError('FORBIDDEN', { code: 'REGISTRATION_CLOSED', message: '本站暂未开放注册' })
    }
  }

  return betterAuth({
    secret,
    baseURL: config.appUrl,
    basePath: '/api/auth',
    logger: {
      log: (level, message, ...details) => console[level === 'debug' ? 'info' : level](`[auth] ${message}`, ...details.map(redactQueryError))
    },
    // 客户端 IP 只取服务端写入的内部请求头（见 server/client-ip.ts），不信任浏览器自带的转发头
    advanced: { ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] } },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 120,
      customRules: {
        '/sign-in/email': { window: 60, max: 10 },
        '/sign-up/email': { window: 3600, max: 30 },
        '/request-password-reset': { window: 3600, max: 20 },
        '/send-verification-email': { window: 3600, max: 20 }
      },
      // 计数写入数据库，多实例共用
      customStorage: {
        consume: async (key, rule) => {
          const result = await consumeRateLimit(database, `auth:${key}`, rule.max, rule.window)
          return { allowed: result.allowed, retryAfter: result.allowed ? null : result.retryAfterSeconds }
        }
      }
    },
    database: drizzleAdapter(orm as never, {
      provider: 'pg',
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification
      }
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      requireEmailVerification: auth.requireEmailVerification,
      resetPasswordTokenExpiresIn: 3600,
      sendResetPassword: async ({ user, url, token }) => {
        await limitMail('reset', user.email)
        await requireMailer().sendPasswordReset(user.email, user.name, pageLink(url, 'reset', token))
      }
    },
    emailVerification: {
      expiresIn: 3600,
      autoSignInAfterVerification: true,
      sendOnSignUp: !!mailer,
      sendVerificationEmail: async ({ user, url, token }) => {
        await limitMail('verify', user.email)
        // 邮箱的安全扫描会自动打开邮件里的链接，因此链接只打开确认页，由用户点击后才验证
        await requireMailer().sendVerification(user.email, user.name, pageLink(url, 'verify', token))
      }
    },
    socialProviders: auth.github
      ? { github: { clientId: auth.github.clientId, clientSecret: auth.github.clientSecret } }
      : {},
    plugins: auth.oauth
      ? [genericOAuth({
          config: [{
            providerId: auth.oauth.providerId,
            clientId: auth.oauth.clientId,
            clientSecret: auth.oauth.clientSecret,
            authorizationUrl: auth.oauth.authorizationUrl,
            tokenUrl: auth.oauth.tokenUrl,
            userInfoUrl: auth.oauth.userInfoUrl,
            scopes: auth.oauth.scopes,
            pkce: true,
            // OIDC 用 sub，普通 OAuth 用 id；库的默认值只认 id
            accountSubject: ({ profile }) => {
              const { sub, id } = profile as { sub?: string | number, id?: string | number }
              return sub ?? id ?? ''
            },
            // name 在 OIDC 中是可选字段，而用户表要求必填
            mapProfileToUser: (profile: Record<string, unknown>) => ({
              name: String(profile.name || profile.preferred_username || profile.login || '用户')
            })
          }]
        })]
      : [],
    user: {
      deleteUser: {
        enabled: true,
        // 数据库记录随用户级联删除，文件需要单独清理
        beforeDelete: async (target) => {
          const files = await orm.select({ key: schema.asset.key }).from(schema.asset).where(eq(schema.asset.userId, target.id))
          for (const file of files) await storage.delete(file.key)
        }
      },
      additionalFields: {
        role: { type: 'string', required: false, defaultValue: 'user', input: false },
        disabled: { type: 'boolean', required: false, defaultValue: false, input: false }
      }
    },
    hooks: {
      // 先于“邮箱是否已注册”的判断，关闭注册时两种情况的响应相同，不会泄露邮箱是否存在
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === EMAIL_SIGN_UP) await requireRegistration(ctx.body?.email, true)
      })
    },
    databaseHooks: {
      user: {
        create: {
          // 所有建号方式都经过这里；后台的注册开关可随时修改，因此在创建时检查
          before: async (newUser, ctx) => {
            await requireRegistration(newUser.email, ctx?.path === EMAIL_SIGN_UP || newUser.emailVerified === true)
          }
        }
      },
      session: {
        create: {
          before: async (newSession) => {
            const [row] = await orm
              .select({
                disabled: schema.user.disabled,
                email: schema.user.email,
                emailVerified: schema.user.emailVerified,
                role: schema.user.role
              })
              .from(schema.user)
              .where(eq(schema.user.id, newSession.userId))
            if (row?.disabled) {
              throw new APIError('FORBIDDEN', { message: '账号已被禁用' })
            }
            // 必须先证明拥有该邮箱：OAuth 可能带来未验证的邮箱，不能据此授予管理员
            const ownsEmail = row?.emailVerified || !auth.requireEmailVerification
            if (row && ownsEmail && row.role !== 'admin' && isAdminEmail(auth, row.email)) {
              await orm.update(schema.user).set({ role: 'admin' }).where(eq(schema.user.id, newSession.userId))
            }
          }
        }
      }
    }
  })
}

export type Auth = ReturnType<typeof buildAuth>

let pending: Promise<Auth> | undefined

/** 每个进程共用一个认证实例，首次调用时初始化。 */
export function getAuth(): Promise<Auth> {
  pending ??= (async () => {
    const services = await useServices()
    const secret = await resolveSecret(services)
    return buildAuth(services, secret)
  })().catch((error) => {
    pending = undefined
    throw error
  })
  return pending
}
