import { connect, createServer, type AddressInfo, type Socket } from 'node:net'
import { inspect } from 'node:util'
import { sql } from 'drizzle-orm'
import { expect, inject, test } from 'vitest'
import { openDatabase } from '../server/database/client'
import { redactQueryError } from '../server/redact'

/** 前 stalled 个连接没有响应，其余转发到真实的 PostgreSQL。 */
async function flakyProxy(stalled: number) {
  const target = new URL(inject('postgresUrl'))
  const upstreamPort = Number(target.port || 5432)
  const upstreamHost = target.hostname
  const sockets: Socket[] = []
  let count = 0
  const server = createServer((socket) => {
    sockets.push(socket)
    socket.on('error', () => {})
    if (++count <= stalled) return
    const upstream = connect(upstreamPort, upstreamHost)
    sockets.push(upstream)
    upstream.on('error', () => {})
    socket.pipe(upstream).pipe(socket)
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  target.hostname = '127.0.0.1'
  target.port = String((server.address() as AddressInfo).port)
  return {
    url: target.href,
    count: () => count,
    close: () => {
      sockets.forEach(socket => socket.destroy())
      server.close()
    }
  }
}

test('连接超时后自动重试，查询正常完成', async () => {
  const proxy = await flakyProxy(1)
  const database = await openDatabase({ kind: 'postgres', url: proxy.url })
  const result = await database.orm.execute(sql`select 42 as answer`) as unknown as { rows: unknown[] }
  expect(result.rows).toEqual([{ answer: 42 }])
  expect(proxy.count()).toBe(2)
  await database.close()
  proxy.close()
})

test('一直连不上时在有限次数后报错', async () => {
  const proxy = await flakyProxy(Infinity)
  await expect(openDatabase({ kind: 'postgres', url: proxy.url })).rejects.toThrow()
  expect(proxy.count()).toBe(3)
  proxy.close()
})

test('数据库错误的日志不含查询参数和冲突值', async () => {
  const database = await openDatabase({ kind: 'postgres', url: inject('postgresUrl') })
  await database.orm.execute(sql`create table if not exists redact_check (email text primary key)`)
  const insert = () => database.orm.execute(sql`insert into redact_check values (${'secret@example.com'})`)
  await insert()
  const error = await insert().then(() => undefined, reason => reason as Error)
  expect(inspect(error)).toContain('secret@example.com')
  const printed = inspect(redactQueryError(new Error('外层', { cause: error })))
  expect(printed).toContain('insert into redact_check')
  expect(printed).toContain('23505')
  expect(printed).not.toContain('secret@example.com')
  await database.orm.execute(sql`drop table redact_check`)
  await database.close()
})
