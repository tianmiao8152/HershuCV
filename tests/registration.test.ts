import { readFile } from 'node:fs/promises'
import { sql } from 'drizzle-orm'
import { expect, inject, test } from 'vitest'
import { openDatabase } from '../server/database/client'
import { isAdminEmail, isRegistrationOpen } from '../server/registration'

test('管理员邮箱比较忽略大小写和首尾空格；未配置时不匹配任何邮箱', () => {
  const auth = { adminEmail: 'Admin@Example.com' }
  expect(isAdminEmail(auth, ' admin@example.COM ')).toBe(true)
  for (const email of ['a@example.com', 'admin@example.com.evil.com', '', undefined, null, {}]) expect(isAdminEmail(auth, email)).toBe(false)
  for (const adminEmail of [undefined, '', ' ']) {
    for (const email of [undefined, '', ' ', 'a@example.com']) expect(isAdminEmail({ adminEmail }, email)).toBe(false)
  }
})

test.each([
  // 环境变量、后台设置、是否开放
  [undefined, undefined, false],
  [undefined, true, true],
  [undefined, false, false],
  [true, undefined, true],
  [true, false, false],
  [false, undefined, false],
  [false, true, false]
])('环境变量 %s、后台 %s 时开放注册为 %s', (env, stored, open) => {
  expect(isRegistrationOpen({ allowRegistration: env }, { allowRegistration: stored })).toBe(open)
})

test('升级迁移清除旧版本默认写入的“开放”，保留公告和明确关闭的设置', async () => {
  const statement = await readFile('drizzle/0002_registration_default.sql', 'utf8')
  const database = await openDatabase({ kind: 'postgres', url: inject('postgresUrl') })
  // 临时表只在同一连接内可见，因此放在一个事务里
  const run = (value: object) => database.orm.transaction(async (tx) => {
    await tx.execute(sql`create temp table app_setting (key text, value jsonb) on commit drop`)
    await tx.execute(sql`insert into app_setting values ('site', ${JSON.stringify(value)}::jsonb)`)
    await tx.execute(sql.raw(statement))
    const result = await tx.execute(sql`select value from app_setting`) as unknown as { rows: { value: object }[] }
    return result.rows[0]!.value
  })
  expect(await run({ allowRegistration: true, announcement: '维护' })).toEqual({ announcement: '维护' })
  expect(await run({ allowRegistration: false, announcement: '' })).toEqual({ allowRegistration: false, announcement: '' })
  await database.close()
})
