// 读取环境变量 FNOS_SIGNING_KEY 和 FNOS_SIGNING_CERT，规范化后写入 <目录>/developer.key 和 developer.crt：
//   node scripts/fpk-material.mjs <目录>
// 可以识别：标准 PEM、BOM、CRLF、首尾引号、写成 \n 的换行、换行丢失，以及 PEM 或 DER 的 Base64 编码。
// 只整理格式，证书和私钥仍须能正常解析并互相匹配。
// 日志只描述格式特征，不要输出内容或底层库的原始错误。
import { createPrivateKey, X509Certificate } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const NAMES = { cert: 'FNOS_SIGNING_CERT', key: 'FNOS_SIGNING_KEY' }
const FILES = { cert: 'developer.crt', key: 'developer.key' }
const CERT_LABELS = ['CERTIFICATE', 'X509 CERTIFICATE', 'TRUSTED CERTIFICATE']
const KEY_LABELS = ['PRIVATE KEY', 'RSA PRIVATE KEY', 'EC PRIVATE KEY']
const attempt = (read) => { try { return read() } catch { return undefined } }

function fail(kind, reason) {
  throw new Error(`${NAMES[kind]} ${reason}。请用文本编辑器打开 ${FILES[kind]}，复制全部内容（包括 BEGIN 和 END 行），在 GitHub 的 Environment release 中重新填写`)
}

const isPrivateKey = der => ['pkcs8', 'pkcs1', 'sec1'].some(type => attempt(() => createPrivateKey({ key: der, format: 'der', type })))
const isCertificate = der => !!attempt(() => new X509Certificate(der))

/** 说明 DER 数据为什么不能解析，只使用长度等特征。 */
function describe(body, der) {
  if (/[^A-Za-z0-9+/=]/.test(body)) return '含有 Base64 以外的字符，可能复制了多余内容或被改动'
  if (der[0] !== 0x30) return `解码后不是证书或私钥数据（共 ${der.length} 字节）`
  const size = der[1] & 0x80 ? der[1] & 0x7f : 0
  const expected = 2 + size + (size ? der.readUIntBE(2, Math.min(size, 6)) : der[1])
  if (expected > der.length) return `内容不完整，应有 ${expected} 字节，实际只有 ${der.length} 字节`
  return `结构不正确（共 ${der.length} 字节）`
}

/** 返回规范化后的 PEM 和做过的处理。 */
export function readMaterial(kind, raw) {
  const notes = []
  const change = (text, next, note) => { if (next !== text) notes.push(note); return next }
  const tidy = (text) => {
    text = change(text, text.replace(/[\uFEFF\u200B-\u200D\u2060]/g, ''), '去掉 BOM 或不可见字符')
    text = change(text, text.replace(/\r\n?/g, '\n'), '统一换行').trim()
    text = change(text, text.replace(/^(["'])([\s\S]*)\1$/, '$2'), '去掉首尾引号')
    return change(text, text.replace(/(?:\\r)?\\n/g, '\n'), '还原写成 \\n 的换行').trim()
  }

  let text = tidy(raw)
  if (!text) fail(kind, '是空的')
  if (!text.includes('-----')) {
    const decoded = /^[A-Za-z0-9+/=\s]+$/.test(text) ? Buffer.from(text, 'base64') : undefined
    if (!decoded) fail(kind, '不是 PEM：没有 BEGIN 行，也不是 Base64 编码')
    if (decoded.includes('-----BEGIN ')) {
      notes.push('解开 Base64 编码的 PEM')
      text = tidy(decoded.toString('utf8'))
    } else {
      notes.push('补上缺少的 BEGIN 和 END 行')
      const label = kind === 'cert' ? 'CERTIFICATE' : 'PRIVATE KEY'
      text = `-----BEGIN ${label}-----\n${text}\n-----END ${label}-----`
    }
  }

  const blocks = [...text.matchAll(/-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/g)]
    .map(([, label, body]) => ({ label, body: body.replace(/\s/g, ''), lines: body.trim().split('\n').length }))
  if (!blocks.length) fail(kind, 'BEGIN 或 END 行不完整，或两行的类型不一致')
  const labels = blocks.map(block => block.label)
  const other = kind === 'cert' ? 'key' : 'cert'
  const wanted = blocks.filter(block => (kind === 'cert' ? CERT_LABELS : KEY_LABELS).includes(block.label))
  if (!wanted.length) {
    if (labels.some(label => label.includes('CERTIFICATE REQUEST'))) fail(kind, '填写的是证书请求 developer.csr，不是需要的文件；证书要在飞牛开发者中心签发后下载')
    if (labels.includes('ENCRYPTED PRIVATE KEY')) fail(kind, kind === 'key' ? '带有口令，工作流无法使用；请先去掉口令' : '填写的是私钥，不是证书')
    if (labels.some(label => (other === 'cert' ? CERT_LABELS : KEY_LABELS).includes(label))) {
      fail(kind, `填写的是${other === 'cert' ? '证书' : '私钥'}，可能与 ${NAMES[other]} 填反了`)
    }
    if (labels.some(label => label.includes('PUBLIC KEY'))) fail(kind, '填写的是公钥')
    if (labels.some(label => label.includes('PKCS7') || label === 'CMS')) fail(kind, '是 PKCS#7 格式，需要 PEM 格式')
    fail(kind, '的 PEM 类型不受支持')
  }
  if (kind === 'cert' && labels.some(label => label.endsWith('PRIVATE KEY'))) fail(kind, '同时包含私钥，证书中不能放私钥')

  const parsed = wanted.map(({ body, lines }) => {
    if (kind === 'key' && body.includes('ENCRYPTED')) fail(kind, '带有口令，工作流无法使用；请先去掉口令')
    const der = Buffer.from(body, 'base64')
    if (kind === 'cert' ? isPrivateKey(der) : isCertificate(der)) {
      fail(kind, `填写的是${other === 'cert' ? '证书' : '私钥'}，可能与 ${NAMES[other]} 填反了`)
    }
    if (lines === 1 && body.length > 64) notes.push('恢复丢失的换行')
    if (/[^A-Za-z0-9+/=]/.test(body)) fail(kind, describe(body, der))
    if (kind === 'cert') {
      const cert = attempt(() => new X509Certificate(der))
      return cert ? cert.toString() : fail(kind, describe(body, der))
    }
    for (const type of ['pkcs8', 'pkcs1', 'sec1']) {
      const key = attempt(() => createPrivateKey({ key: der, format: 'der', type }))
      if (key) return key.export({ type: 'pkcs8', format: 'pem' })
    }
    return fail(kind, describe(body, der))
  })
  return { all: parsed, notes: [...new Set(notes)] }
}

/** 证书文件可能附带上级证书，只取与私钥匹配的那一张。 */
export function readPair(rawKey, rawCert) {
  const key = readMaterial('key', rawKey)
  const cert = readMaterial('cert', rawCert)
  if (key.all.length > 1) fail('key', '包含多个私钥')
  const privateKey = createPrivateKey(key.all[0])
  const matched = cert.all.find(pem => new X509Certificate(pem).checkPrivateKey(privateKey))
  if (!matched) throw new Error('私钥与证书不匹配。证书必须由这个私钥生成的 developer.csr 签发；请确认两项来自同一次申请，必要时重新申请证书')
  if (cert.all.length > 1) cert.notes.push(`从 ${cert.all.length} 张证书中选用与私钥匹配的一张`)
  return { key: key.all[0], cert: matched, notes: { key: key.notes, cert: cert.notes } }
}

if (process.argv[1]?.endsWith('fpk-material.mjs')) {
  try {
    const dir = process.argv[2]
    if (!dir) throw new Error('用法：node scripts/fpk-material.mjs <目录>')
    const pair = readPair(process.env[NAMES.key] ?? '', process.env[NAMES.cert] ?? '')
    for (const kind of ['key', 'cert']) {
      writeFileSync(join(dir, FILES[kind]), pair[kind], { mode: 0o600 })
      console.log(`${NAMES[kind]}：${pair.notes[kind].join('、') || '标准 PEM'}`)
    }
  } catch (error) {
    console.log(`${process.env.GITHUB_ACTIONS ? '::error::' : ''}签名材料有误：${error.message}`)
    process.exit(1)
  }
}
