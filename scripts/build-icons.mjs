// 由 public/favicon.svg 导出各尺寸图标和分享图。修改图标后运行 `npm run icons`，并提交结果。
// 需要 Playwright 的浏览器；本机可设置 PLAYWRIGHT_CHANNEL=msedge 使用已安装的 Edge。
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { BRAND } from '../shared/brand.ts'

const source = readFileSync('public/favicon.svg', 'utf8').replace(/<title>.*<\/title>/, '')
/** 系统会自行裁切圆角的平台使用直角底图；scale 缩小图案，为裁切留出安全区 */
const square = scale => source
  .replace('rx="14"', '')
  .replace('<g id="crane">', `<g id="crane" transform="translate(${32 * (1 - scale)} ${32 * (1 - scale)}) scale(${scale})">`)

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined })
const page = await browser.newPage()

async function render(html, width, height = width) {
  await page.setViewportSize({ width, height })
  await page.setContent(`<style>body{margin:0}body>svg{display:block;width:${width}px;height:${height}px}</style>${html}`)
  await page.evaluate(() => document.fonts.ready)
  return page.screenshot({ omitBackground: true })
}

/** ICO 容器内直接存放 PNG，现代浏览器和 Windows 都支持。 */
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  let offset = header.length
  images.forEach(({ size, data }, index) => {
    const at = 6 + 16 * index
    header[at] = size
    header[at + 1] = size
    header.writeUInt16LE(1, at + 4)
    header.writeUInt16LE(32, at + 6)
    header.writeUInt32LE(data.length, at + 8)
    header.writeUInt32LE(offset, at + 12)
    offset += data.length
  })
  return Buffer.concat([header, ...images.map(image => image.data)])
}

const small = []
for (const size of [16, 32, 48]) small.push({ size, data: await render(source, size) })
writeFileSync('public/favicon.ico', ico(small))
writeFileSync('public/icon-192.png', await render(source, 192))
writeFileSync('public/icon-512.png', await render(source, 512))
writeFileSync('public/icon-maskable-512.png', await render(square(0.8), 512))
writeFileSync('public/apple-touch-icon.png', await render(square(0.88), 180))
// 飞牛应用包：包图标和桌面入口图标
for (const [name, size] of [['ICON.PNG', 64], ['ICON_256.PNG', 256], ['app/ui/images/icon_64.png', 64], ['app/ui/images/icon_256.png', 256]]) {
  writeFileSync(`fnos/${name}`, await render(source, size))
}
writeFileSync('public/og.png', await render(`
  <style>
    main { box-sizing: border-box; width: 1200px; height: 630px; padding: 0 96px; display: flex; align-items: center; gap: 64px; background: #f3f2f1; color: #201f1e; font-family: "Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif }
    main svg { width: 260px; height: 260px; flex: none }
    h1 { margin: 0; font-size: 72px; line-height: 1.2; white-space: nowrap }
    p { margin: 20px 0 0; font-size: 36px; color: #605e5c }
    p + p { margin-top: 28px; font-size: 32px; color: #106ebe }
  </style>
  <main>${source}<div><h1>${BRAND.name}</h1><p>${BRAND.tagline}</p><p>${BRAND.slogan}</p></div></main>`, 1200, 630))
await browser.close()
console.log('图标已导出到 public/ 和 fnos/')
