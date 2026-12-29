// 部署公共服务到 EdgeOne。用法：npm run deploy:edgeone [-- preview]
// 需要先安装并登录 CLI（@edgeone/makers），并用 makers link 关联项目。
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

const environment = process.argv[2] ?? 'production'
if (!['production', 'preview'].includes(environment)) {
  console.error('环境只能是 production 或 preview')
  process.exit(1)
}
// CLI 会把线上环境变量写入 .env。已有 .env 时停止，避免覆盖本地配置
if (existsSync('.env')) {
  console.error('检测到 .env：部署会用线上变量覆盖它，请先移走再部署')
  process.exit(1)
}

if (!existsSync('.edgeone/project.json')) {
  console.error('尚未关联项目，请先运行 makers link')
  process.exit(1)
}
// 构建器会临时改写 nuxt.config.ts 并清空 .edgeone，失败时不还原，因此自行备份
const backups = ['nuxt.config.ts', '.edgeone/project.json'].map(path => [path, readFileSync(path)])

const result = spawnSync(`makers deploy --platform skill-unknown -e ${environment} --json`, {
  shell: true,
  encoding: 'utf8',
  maxBuffer: 1 << 28,
  stdio: ['ignore', 'pipe', 'inherit'],
  env: { ...process.env, PAGES_SOURCE: 'skills' }
})
// 生产密钥不留在本地，否则本地开发会连上线上数据库
rmSync('.env', { force: true })
rmSync('.edgeone-nitro-config.mjs', { force: true })
mkdirSync('.edgeone', { recursive: true })
for (const [path, content] of backups) writeFileSync(path, content)

const line = result.stdout?.split('\n').findLast(text => text.startsWith('{'))
if (result.status !== 0 || !line) {
  console.error('部署失败，原因见上方输出')
  process.exit(1)
}
const { deploymentId, url } = JSON.parse(line)
mkdirSync('.data', { recursive: true })
writeFileSync('.data/deploy-url.txt', url)
console.log(`部署成功：${deploymentId}。带签名的默认域名链接已写入 .data/deploy-url.txt`)
