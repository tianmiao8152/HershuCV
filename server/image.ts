import jpeg from 'jpeg-js'
import { PNG } from 'pngjs'

export type ImageType = 'image/png' | 'image/jpeg'

export class ImageError extends Error {
  override name = 'ImageError'
}

const MAX_SIDE = 4096
const MAX_PIXELS = 16_000_000

/** 按文件头判断真实类型，不看文件名和声明的类型。 */
export function detectImage(bytes: Uint8Array): ImageType | null {
  if ([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A].every((byte, index) => bytes[index] === byte)) return 'image/png'
  if (bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) return 'image/jpeg'
  return null
}

/**
 * 解码后重新编码，去掉元数据（含拍摄位置）和附加内容。
 * 使用纯 JS 编解码，Docker 与 EdgeOne 都不需要原生模块。WebP 等格式由浏览器裁剪时转成 JPEG/PNG。
 */
export function reencodeImage(bytes: Uint8Array): { type: ImageType, data: Uint8Array } {
  const type = detectImage(bytes)
  if (!type) throw new ImageError('只支持 PNG、JPEG 图片')
  const input = Buffer.from(bytes)
  try {
    if (type === 'image/png') {
      // 解码前先看 IHDR 中的尺寸，防止小文件解压出超大图片
      assertSize(input.readUInt32BE(16), input.readUInt32BE(20))
      const { width, height, data } = PNG.sync.read(input)
      const output = new PNG({ width, height })
      data.copy(output.data)
      return { type, data: new Uint8Array(PNG.sync.write(output)) }
    }
    const decoded = jpeg.decode(input, { maxResolutionInMP: MAX_PIXELS / 1e6, maxMemoryUsageInMB: 256 })
    assertSize(decoded.width, decoded.height)
    // 只传像素：decoded 还带有 exifBuffer 和 comments，直接传入会被写回新文件
    const { width, height, data } = decoded
    return { type, data: new Uint8Array(jpeg.encode({ width, height, data }, 90).data) }
  } catch (error) {
    if (error instanceof ImageError) throw error
    throw new ImageError('图片已损坏或尺寸过大')
  }
}

function assertSize(width: number, height: number) {
  if (!width || !height || width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS) {
    throw new ImageError('图片尺寸过大，边长不能超过 4096 像素且总像素不超过 1600 万')
  }
}
