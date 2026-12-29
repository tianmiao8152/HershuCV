// 打包数据维护命令。依赖不打包，直接使用 .output/server/node_modules 中的同一份。
import { build } from 'esbuild'

await build({
  entryPoints: ['scripts/data.ts'],
  outfile: '.output/server/data.mjs',
  bundle: true,
  packages: 'external',
  platform: 'node',
  format: 'esm',
  target: 'node22',
  logLevel: 'warning'
})
