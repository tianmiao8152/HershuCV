import { lt, sql } from 'drizzle-orm'
import type { Database } from './database/client'
import { rateLimit } from './database/schema'

export interface RateLimitResult {
  allowed: boolean
  remaining: number
  retryAfterSeconds: number
}

/**
 * 固定窗口计数，数据存在数据库里，适配多实例部署。
 * 窗口过期后下一次调用重新从 1 计数。
 */
export async function consumeRateLimit(
  database: Database,
  key: string,
  limit: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const expiresAt = new Date(Date.now() + windowSeconds * 1000)
  const now = new Date()
  const [row] = await database.orm.insert(rateLimit)
    .values({ key, count: 1, expiresAt })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: {
        count: sql`case when ${rateLimit.expiresAt} <= ${now} then 1 else ${rateLimit.count} + 1 end`,
        expiresAt: sql`case when ${rateLimit.expiresAt} <= ${now} then ${expiresAt} else ${rateLimit.expiresAt} end`
      }
    })
    .returning()

  // 偶尔清理过期计数，避免表无限增长
  if (Math.random() < 0.01) await database.orm.delete(rateLimit).where(lt(rateLimit.expiresAt, now))

  const count = row!.count
  const expires = row!.expiresAt instanceof Date ? row!.expiresAt : new Date(row!.expiresAt)
  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
    retryAfterSeconds: Math.max(1, Math.ceil((expires.getTime() - Date.now()) / 1000))
  }
}
