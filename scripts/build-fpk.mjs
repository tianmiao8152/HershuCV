// 生成飞牛安装包。先执行 npm run build，再执行 npm run build:fpk。
// 默认下载飞牛官方的 fnpack 并核对 SHA-256；也可以用 FNPACK 指定本机已有的 fnpack。
// 设置 FNPACK_KEY 和 FNPACK_CERT（文件路径）时签名并校验，生成 dist/hershucv-<版本>.fpk；
// 否则生成 dist/hershucv-<版本>-unsigned.fpk，只能手动安装，不能上架。
// --prebuilt：直接使用已准备好的 dist/fnos/<包名>，不重新复制构建结果。
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { copyLinks } from './copy-links.mjs'
import { checkKeyPair, verifyPackage } from './verify-fpk.mjs'

const FNPACK_VERSION = '1.3.4'
const FNPACK_FILES = {
  'win32-x64': ['windows-amd64', '26c2b71a39c6dd27f466caac9798976d9e20e415e379087f7dbda6f28dd60dea'],
  'linux-x64': ['linux-amd64', 'f1c8579c161b4dea79cbe193343a32a52b238a77312c73ade7672880408a0269']
}

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const root = resolve('dist/fnos')
const appname = readFileSync('fnos/manifest', 'utf8').match(/^appname=(\S+)/m)[1]
const target = join(root, appname)
const { FNPACK_KEY: key, FNPACK_CERT: cert } = process.env
if (!key !== !cert) throw new Error('FNPACK_KEY 与 FNPACK_CERT 必须同时设置')

async function fnpack() {
  if (process.env.FNPACK) return process.env.FNPACK
  const entry = FNPACK_FILES[`${process.platform}-${process.arch}`]
  if (!entry) throw new Error('没有适合当前系统的 fnpack 校验值，请从飞牛开放平台下载后用 FNPACK 指定路径')
  const [name, sha256] = entry
  const path = resolve(`dist/tools/fnpack-${FNPACK_VERSION}${process.platform === 'win32' ? '.exe' : ''}`)
  if (!existsSync(path)) {
    const response = await fetch(`https://static2.fnnas.com/fnpack/fnpack-${FNPACK_VERSION}-${name}`)
    if (!response.ok) throw new Error(`下载 fnpack 失败：HTTP ${response.status}`)
    mkdirSync('dist/tools', { recursive: true })
    writeFileSync(path, Buffer.from(await response.arrayBuffer()))
  }
  if (createHash('sha256').update(readFileSync(path)).digest('hex') !== sha256) {
    rmSync(path)
    throw new Error('fnpack 的校验值不一致，已删除下载的文件')
  }
  chmodSync(path, 0o755)
  return path
}

async function prepare() {
  if (!existsSync('.output/server/index.mjs')) throw new Error('没有找到 .output，请先执行 npm run build')
  if (existsSync('.output/nitro.json') && JSON.parse(readFileSync('.output/nitro.json', 'utf8')).preset?.includes('edgeone')) {
    throw new Error('.output 是 EdgeOne 的构建结果，请重新执行 npm run build')
  }

  rmSync(root, { recursive: true, force: true })
  cpSync('fnos', target, { recursive: true })
  cpSync('.output/server', join(target, 'app/server'), { recursive: true, verbatimSymlinks: false })
  cpSync('.output/public', join(target, 'app/public'), { recursive: true })
  cpSync('drizzle', join(target, 'app/drizzle'), { recursive: true })
  // 不放在包根目录，以免飞牛在安装时要求同意协议；GPL 要求附带许可证全文，因此放在应用文件中
  cpSync('LICENSE', join(target, 'app/COPYING'))
  await copyLinks(join(target, 'app/server/node_modules'))

  // 脚本在 Windows 上检出时可能带 CRLF，在飞牛上会无法执行
  const texts = ['manifest', ...['cmd', 'config', 'wizard'].flatMap(dir => readdirSync(join(target, dir)).map(name => join(dir, name)))]
  for (const name of texts) {
    const path = join(target, name)
    let text = readFileSync(path, 'utf8').replaceAll('\r\n', '\n')
    if (name === 'manifest') text = text.replace(/^version=.*$/m, `version=${version}`)
    writeFileSync(path, text)
    if (name.startsWith('cmd')) chmodSync(path, 0o755)
  }
}

if (key && cert) checkKeyPair(key, cert)
if (!process.argv.includes('--prebuilt')) await prepare()
else if (!existsSync(join(target, 'manifest'))) throw new Error(`没有找到 dist/fnos/${appname}，请先执行 npm run build:fpk`)

const signing = key && cert ? ['--key', resolve(key), '--cert', resolve(cert)] : ['--nosign']
for (const name of readdirSync(root).filter(name => name.endsWith('.fpk'))) rmSync(join(root, name))
execFileSync(await fnpack(), ['build', '--directory', target, ...signing], { cwd: root, stdio: 'inherit' })

const built = readdirSync(root).find(name => name.endsWith('.fpk'))
if (!built) throw new Error('fnpack 没有生成 .fpk 文件')
const outputDir = process.env.FPK_OUTPUT_DIR || 'dist'
mkdirSync(outputDir, { recursive: true })
// 清除之前的安装包，避免已签名和未签名的包混在一起
for (const name of readdirSync(outputDir).filter(name => /^hershucv-.*\.fpk$/.test(name))) rmSync(join(outputDir, name))
const output = join(outputDir, `hershucv-${version}${key ? '' : '-unsigned'}.fpk`)
renameSync(join(root, built), output)
const state = verifyPackage(output, cert)
const data = readFileSync(output)
console.log(`${basename(output)} ${(data.length / 1048576).toFixed(1)} MB sha256=${createHash('sha256').update(data).digest('hex')} ${state}`)
