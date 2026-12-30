// 检查安装包的签名状态：
//   node scripts/verify-fpk.mjs <fpk> --cert <证书>   必须由该证书签名，且内容与签名清单一致
//   node scripts/verify-fpk.mjs <fpk> --unsigned      必须没有签名，且文件名标明 -unsigned
// 飞牛没有公开签名值所覆盖内容的格式，这里只确认签名值由证书对应的私钥生成；
// 证书是否由飞牛签发、是否已注销，由开发者中心和飞牛系统判断。
import { execFileSync } from 'node:child_process'
import { constants, createHash, createPrivateKey, publicDecrypt, X509Certificate } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SIGNATURE_FILES = ['META-INF/checksums.json', 'META-INF/developer.crt', 'META-INF/signature.json']
const sha256 = data => createHash('sha256').update(data).digest('hex')
const check = (ok, text) => { if (!ok) throw new Error(text) }

// 解析失败时不输出原始错误，避免带出文件内容
function parse(text, read) {
  try {
    return read()
  } catch {
    throw new Error(text)
  }
}

export function readCertificate(path) {
  const cert = parse('证书不是有效的 PEM 证书', () => new X509Certificate(readFileSync(path)))
  const now = Date.now()
  check(now >= Date.parse(cert.validFrom), `证书尚未生效，生效时间 ${cert.validFrom}`)
  check(now <= Date.parse(cert.validTo), `证书已过期，到期时间 ${cert.validTo}`)
  return cert
}

export function checkKeyPair(keyPath, certPath) {
  const cert = readCertificate(certPath)
  const key = parse('私钥不是有效的 PEM 私钥，或带有口令', () => createPrivateKey(readFileSync(keyPath)))
  check(cert.checkPrivateKey(key), '私钥与证书不匹配')
}

export function verifyPackage(path, certPath) {
  const dir = mkdtempSync(join(tmpdir(), 'hershucv-verify-'))
  try {
    execFileSync('tar', ['-xzf', '-'], { cwd: dir, input: readFileSync(path) })
    const files = readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter(entry => !entry.isDirectory())
      .map(entry => join(entry.parentPath, entry.name).slice(dir.length + 1).replaceAll('\\', '/'))
    const signature = files.filter(name => name.startsWith('META-INF/')).sort()
    const named = basename(path).endsWith('-unsigned.fpk')

    if (!certPath) {
      check(!signature.length, '安装包含有签名文件，不是未签名包')
      check(named, '未签名包的文件名必须以 -unsigned.fpk 结尾')
      return '未签名'
    }

    const cert = readCertificate(certPath)
    check(!named, '已签名包的文件名不应带 -unsigned')
    check(signature.join() === SIGNATURE_FILES.join(), `签名文件不完整：${signature.join('、') || '没有签名'}`)
    const read = name => readFileSync(join(dir, name))
    const sums = parse('checksums.json 格式不正确', () => JSON.parse(read(SIGNATURE_FILES[0])))
    const info = parse('signature.json 格式不正确', () => JSON.parse(read(SIGNATURE_FILES[2])))
    const packed = parse('包内证书格式不正确', () => new X509Certificate(read(SIGNATURE_FILES[1])))

    check(sha256(packed.raw) === sha256(cert.raw), '包内证书不是配置的证书')
    check(info.certificate_sha256 === sha256(cert.raw), '签名记录的证书指纹不一致')
    check(info.algorithm === 'RSA-SHA256' && sums.hash === 'sha256' && Array.isArray(sums.files), '签名或摘要算法与预期不符')
    // PKCS#1 v1.5 解出的应是 19 字节的 SHA-256 前缀加 32 字节摘要；不是该私钥生成的签名值会解密失败
    const decoded = parse('签名值不是由证书对应的私钥生成', () =>
      publicDecrypt({ key: cert.publicKey, padding: constants.RSA_PKCS1_PADDING }, Buffer.from(info.signature, 'base64')))
    check(decoded.length === 51 && decoded.toString('hex').startsWith('3031300d060960864801650304020105000420'), '签名值不是 SHA-256 签名')

    const actual = files.filter(name => !name.startsWith('META-INF/')).sort()
    check(actual.join('\n') === sums.files.map(file => file.path).sort().join('\n'), '签名清单与包内文件不一致')
    for (const file of sums.files) check(sha256(read(file.path)) === file.sha256, `${file.path} 与签名清单的摘要不一致`)
    return `已签名，${actual.length} 个文件与清单一致，证书有效期至 ${cert.validTo}`
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [path, mode, certPath] = process.argv.slice(2)
  if (!path || !(mode === '--unsigned' || (mode === '--cert' && certPath))) {
    console.error('用法：node scripts/verify-fpk.mjs <fpk> --cert <证书> | --unsigned')
    process.exit(2)
  }
  try {
    console.log(`${basename(path)}：${verifyPackage(path, mode === '--cert' ? certPath : undefined)}`)
  } catch (error) {
    console.error(`校验失败：${error.message}`)
    process.exit(1)
  }
}
