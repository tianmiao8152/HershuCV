import { sql } from 'drizzle-orm'
import { useServices } from '../services'

export default defineEventHandler(async (event) => {
  setHeader(event, 'cache-control', 'no-store')
  try {
    const { database, storage } = await useServices()
    await database.orm.execute(sql`select 1`)
    return { status: 'ok', database: database.kind, storage: storage.kind }
  } catch {
    // 原因只写日志，不对外公开
    setResponseStatus(event, 503)
    return { status: 'unavailable' }
  }
})
