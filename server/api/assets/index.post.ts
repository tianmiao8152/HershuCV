import { randomUUID } from 'node:crypto'
import { createError, readMultipartFormData } from 'h3'
import { requireUser } from '../../auth/session'
import { asset } from '../../database/schema'
import { ImageError, reencodeImage } from '../../image'
import { consumeRateLimit } from '../../rate-limit'
import { useServices } from '../../services'
import { limitBodySize } from '../../utils/http'

const MAX_BYTES = 2 * 1024 * 1024

/** 上传图片（头像等）。校验大小和真实类型，重新编码后保存。 */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  limitBodySize(event, MAX_BYTES + 64 * 1024, '文件不能超过 2MB')
  const { database, storage } = await useServices()

  const limit = await consumeRateLimit(database, `asset-upload:${user.id}`, 60, 3600)
  if (!limit.allowed) {
    setHeader(event, 'retry-after', limit.retryAfterSeconds)
    throw createError({ statusCode: 429, statusMessage: 'Too Many Requests', message: '上传过于频繁，请稍后再试' })
  }

  const parts = await readMultipartFormData(event).catch(() => undefined)
  const file = parts?.find(part => part.name === 'file' && part.data?.length)
  if (!file) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: '请使用 multipart/form-data 上传，文件字段名为 file' })
  }
  if (file.data.length > MAX_BYTES) {
    throw createError({ statusCode: 413, statusMessage: 'Payload Too Large', message: '文件不能超过 2MB' })
  }

  let image: ReturnType<typeof reencodeImage>
  try {
    image = reencodeImage(file.data)
  } catch (error) {
    if (error instanceof ImageError) {
      throw createError({ statusCode: 415, statusMessage: 'Unsupported Media Type', message: error.message })
    }
    throw error
  }

  const key = `assets/${user.id}/${randomUUID()}.${image.type === 'image/png' ? 'png' : 'jpg'}`
  await storage.put(key, image.data, image.type)
  try {
    const [row] = await database.orm
      .insert(asset)
      .values({ userId: user.id, key, contentType: image.type, size: image.data.length })
      .returning()
    setResponseStatus(event, 201)
    return { asset: { id: row!.id, contentType: row!.contentType, size: row!.size, url: `/api/assets/${row!.id}` } }
  } catch (error) {
    await storage.delete(key).catch(() => undefined)
    throw error
  }
})
