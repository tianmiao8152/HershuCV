import { lstat, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { copyLinks } from '../scripts/copy-links.mjs'

it('把产物中的目录链接替换为真实文件，且不影响链接指向的原文件', async () => {
  const root = await mkdtemp(join(tmpdir(), 'hershucv-links-'))
  try {
    const target = join(root, '.nitro', 'demo@1.0.0')
    const links = [join(root, 'demo'), join(root, 'parent', 'node_modules', 'demo')]
    await mkdir(target, { recursive: true })
    await mkdir(join(root, 'parent', 'node_modules'), { recursive: true })
    await writeFile(join(target, 'index.js'), 'demo')
    for (const link of links) await symlink(target, link, 'junction')

    expect(await copyLinks(root)).toBe(2)

    for (const link of links) {
      expect((await lstat(link)).isSymbolicLink()).toBe(false)
      expect(await readFile(join(link, 'index.js'), 'utf8')).toBe('demo')
    }
    expect(await readFile(join(target, 'index.js'), 'utf8')).toBe('demo')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
