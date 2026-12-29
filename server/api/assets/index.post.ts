import { randomUUID } from 'node:crypto'
import { createError } from 'h3'
import { z } from 'zod'
import { requireUser } from '../../auth/session'
import { asset } from '../../database/schema'
import { ImageError, reencodeImage } from '../../image'
import { consumeRateLimit } from '../../rate-limit'
import { useServices } from '../../services'
import { readBodyValidated } from '../../utils/http'

const MAX_BYTES = 2 * 1024 * 1024
const TOO_LARGE = '文件不能超过 2MB'
// EdgeOne 会把请求体当作文本转发，二进制上传会损坏，因此用 Base64 传输
const bodySchema = z.strictObject({ data: z.base64().min(1) })

/** 上传图片（头像等）。校验大小和真实类型，重新编码后保存。 */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { database, storage } = await useServices()

  const limit = await consumeRateLimit(database, `asset-upload:${user.id}`, 60, 3600)
  if (!limit.allowed) {
    setHeader(event, 'retry-after', limit.retryAfterSeconds)
    throw createError({ statusCode: 429, statusMessage: 'Too Many Requests', message: '上传过于频繁，请稍后再试' })
  }

  const body = await readBodyValidated(event, bodySchema, Math.ceil(MAX_BYTES / 3) * 4 + 1024, TOO_LARGE)
  const file = Buffer.from(body.data, 'base64')
  if (file.length > MAX_BYTES) {
    throw createError({ statusCode: 413, statusMessage: 'Payload Too Large', message: TOO_LARGE })
  }

  let image: ReturnType<typeof reencodeImage>
  try {
    image = reencodeImage(file)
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
