import { eq } from 'drizzle-orm'
import { requireUser } from '../../auth/session'
import { asset, resume } from '../../database/schema'
import { useServices } from '../../services'

/** 导出个人数据：账号资料、全部简历和文件清单（文件可按 url 下载）。 */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { database: { orm } } = await useServices()
  const resumes = await orm.select().from(resume).where(eq(resume.userId, user.id))
  const files = await orm.select().from(asset).where(eq(asset.userId, user.id))
  setHeader(event, 'cache-control', 'no-store')
  setHeader(event, 'content-disposition', 'attachment; filename="hershucv-export.json"')
  return {
    exportedAt: new Date().toISOString(),
    user: { id: user.id, name: user.name, email: user.email, createdAt: user.createdAt },
    resumes: resumes.map(({ userId: _, ...item }) => item),
    files: files.map(item => ({ id: item.id, contentType: item.contentType, size: item.size, createdAt: item.createdAt, url: `/api/assets/${item.id}` }))
  }
})
