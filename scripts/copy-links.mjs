import { cp, readdir, realpath, rm } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * 依赖存在多个版本时，Nitro 用目录链接指向 node_modules/.nitro 中的实际文件。
 * EdgeOne 上传产物时会丢掉链接，运行时报“找不到包”，因此把链接替换为真实文件。
 * @param {string} dir
 * @returns {Promise<number>} 替换的链接数量
 */
export async function copyLinks(dir) {
  let count = 0
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isSymbolicLink()) {
      const target = await realpath(path)
      await rm(path, { recursive: true })
      await cp(target, path, { recursive: true, dereference: true })
      count++
    } else if (entry.isDirectory()) {
      count += await copyLinks(path)
    }
  }
  return count
}
