import { existsSync, readFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { expect, test } from 'vitest'
import { BRAND } from '../shared/brand'

const readme = readFileSync('README.md', 'utf8')

test('README、package.json 和网页清单与品牌文案一致', () => {
  for (const text of [BRAND.name, BRAND.tagline, BRAND.slogan]) {
    expect(readme).toContain(text)
    expect(BRAND.title).toContain(text)
  }
  expect(JSON.parse(readFileSync('package.json', 'utf8')).description).toBe(BRAND.title)
  const manifest = JSON.parse(readFileSync('public/site.webmanifest', 'utf8'))
  expect(manifest).toMatchObject({ name: BRAND.name, short_name: BRAND.shortName })
  expect(manifest.description).toContain(BRAND.slogan)
  for (const icon of manifest.icons) {
    const { width, height } = PNG.sync.read(readFileSync(`public${icon.src}`))
    expect(`${width}x${height}`).toBe(icon.sizes)
  }
})

test('图标尺寸齐全', () => {
  const ico = readFileSync('public/favicon.ico')
  expect(Array.from({ length: ico.readUInt16LE(4) }, (_, index) => ico[6 + 16 * index])).toEqual([16, 32, 48])
  const size = (file: string) => {
    const { width, height } = PNG.sync.read(readFileSync(`public/${file}`))
    return [width, height]
  }
  expect(size('apple-touch-icon.png')).toEqual([180, 180])
  expect(size('og.png')).toEqual([1200, 630])
})

test('README 的站内链接和 npm 命令都存在', () => {
  const links = [...readme.matchAll(/(?:\]\(|src=")([^)"]+)/g)].map(match => match[1]!).filter(link => !link.startsWith('http'))
  expect(links.length).toBeGreaterThan(8)
  for (const link of links) {
    const [file, anchor] = decodeURI(link).split('#')
    expect(existsSync(file!), link).toBe(true)
    if (!anchor) continue
    const headings = [...readFileSync(file!, 'utf8').matchAll(/^#+ (.+?)\r?$/gm)].map(match => match[1])
    expect(headings, link).toContain(anchor)
  }
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'))
  for (const [, name] of readme.matchAll(/npm run ([\w:]+)/g)) expect(scripts, name).toHaveProperty([name!])
})
