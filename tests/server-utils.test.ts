import jpeg from 'jpeg-js'
import { PNG } from 'pngjs'
import { describe, expect, it } from 'vitest'
import { reencodeImage } from '../server/image'
import { passwordResetEmail, verificationEmail } from '../server/mail-templates'

describe('图片重新编码', () => {
  it('JPEG 去掉元数据', () => {
    const source = jpeg.encode({ width: 8, height: 8, data: Buffer.alloc(256, 120) }, 90).data
    const text = Buffer.from('GPS-SECRET')
    const comment = Buffer.concat([Buffer.from([0xFF, 0xFE, 0, text.length + 2]), text])
    const input = Buffer.concat([source.subarray(0, 2), comment, source.subarray(2)])
    const result = reencodeImage(input)
    expect(result.type).toBe('image/jpeg')
    expect(Buffer.from(result.data).includes('GPS-SECRET')).toBe(false)
    expect(jpeg.decode(result.data).width).toBe(8)
  })

  it('解码前拒绝声明为超大尺寸的 PNG', () => {
    const input = PNG.sync.write(new PNG({ width: 1, height: 1 }))
    input.writeUInt32BE(50_000, 16)
    expect(() => reencodeImage(input)).toThrow('尺寸过大')
  })

  it('拒绝非图片内容', () => {
    expect(() => reencodeImage(Buffer.from('<svg/>'))).toThrow('只支持')
  })
})

it.each([verificationEmail, passwordResetEmail])('邮件转义用户名并包含链接', (render) => {
  const mail = render({ name: '<img src=x>', url: 'https://cv.example.com/a?b=1&c=2' })
  expect(mail.html).not.toContain('<img src=x>')
  expect(mail.html).toContain('b=1&amp;c=2')
  expect(mail.text).toContain('https://cv.example.com/a?b=1&c=2')
})
