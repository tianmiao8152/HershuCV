import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { resolve } from 'node:path'

const entry = resolve('.output/server/index.mjs')
const CLEAN = /^(S3_|DATABASE_URL|DEPLOY_TARGET|DATA_DIR|SMTP_|AUTH_|GITHUB_|OAUTH_|ADMIN_EMAIL|APP_URL|MIGRATIONS_DIR|TRUSTED_IP_HEADER|NUXT_PUBLIC_)/

export function freePort() {
  return new Promise<number>((done, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number }
      server.close(() => done(port))
    })
  })
}

export interface ServerHandle {
  port: number
  baseURL: string
  logs: () => string
  stop: () => Promise<void>
}

/** 以给定环境变量启动构建后的 Nitro 服务，等健康检查通过后返回。测试需要注册多个账号，因此这里开放注册。 */
export async function startServer(dataDir: string, env: Record<string, string> = {}): Promise<ServerHandle> {
  const port = await freePort()
  const base = { ...process.env }
  for (const key of Object.keys(base)) if (CLEAN.test(key)) delete base[key]
  let logs = ''
  const child: ChildProcess = spawn(process.execPath, [entry], {
    env: { ...base, DATA_DIR: dataDir, PORT: String(port), HOST: '127.0.0.1', AUTH_ALLOW_REGISTRATION: 'true', APP_URL: `http://127.0.0.1:${port}`, ...env },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  child.stdout!.on('data', chunk => logs += chunk)
  child.stderr!.on('data', chunk => logs += chunk)

  const stop = async () => {
    if (child.exitCode !== null || child.signalCode !== null) return
    const closed = new Promise(done => child.once('close', done))
    child.kill()
    await closed
  }

  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`服务提前退出（${child.exitCode}）：\n${logs}`)
    }
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`)
      if (response.ok) return { port, baseURL: `http://127.0.0.1:${port}`, logs: () => logs, stop }
    } catch {
      // 尚未监听，继续等待
    }
    await new Promise(done => setTimeout(done, 250))
  }
  await stop()
  throw new Error(`服务未在 30 秒内就绪：\n${logs}`)
}

export interface CapturedMail {
  from: string
  to: string[]
  subject: string
  text: string
  raw: string
}

/** 本地测试 SMTP：收集邮件内容，不真正投递。 */
export async function startTestSmtpServer() {
  const { SMTPServer } = await import('smtp-server')
  const mails: CapturedMail[] = []
  const server = new SMTPServer({
    authOptional: true,
    disabledCommands: ['STARTTLS', 'AUTH'],
    onRcptTo(address: { address: string }, session: unknown, callback: (error?: Error | null) => void) {
      ;(session as { rcpt?: string[] }).rcpt ??= []
      ;(session as { rcpt: string[] }).rcpt.push(address.address)
      callback()
    },
    onData(stream: NodeJS.ReadableStream, session: { envelope?: { mailFrom?: { address?: string }, rcptTo?: { address?: string }[] } }, callback: (error?: Error | null) => void) {
      let raw = ''
      stream.on('data', chunk => raw += chunk)
      stream.on('end', () => {
        const headers = (raw.split(/\r?\n\r?\n/)[0] ?? '').replace(/\r?\n[ \t]+/g, ' ')
        const subject = decodeMimeWords(/^Subject: (.*)$/mi.exec(headers)?.[1]?.trim() ?? '')
        const from = session.envelope?.mailFrom?.address ?? ''
        const to = (session.envelope?.rcptTo ?? []).map(item => item.address ?? '').filter(Boolean)
        mails.push({ from, to, subject, text: decodeQuotedPrintable(raw), raw })
        callback()
      })
    }
  })
  const port = await freePort()
  await new Promise<void>((done, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', done)
  })
  return {
    port,
    mails,
    async waitForMail(predicate: (mail: CapturedMail) => boolean, timeout = 15_000): Promise<CapturedMail> {
      const end = Date.now() + timeout
      while (Date.now() < end) {
        const found = mails.find(predicate)
        if (found) return found
        await new Promise(done => setTimeout(done, 100))
      }
      throw new Error(`没有等到符合条件的邮件，已收到 ${mails.length} 封`)
    },
    close: () => new Promise<void>((done, reject) => server.close((error?: Error | null) => error ? reject(error) : done()))
  }
}

function decodeQuotedPrintable(value: string) {
  return value.replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))
}

/** 解码邮件头里的 =?UTF-8?Q?...?= / =?UTF-8?B?...?= 编码单词。 */
function decodeMimeWords(value: string) {
  return value.replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_, _charset: string, encoding: string, text: string) => {
    if (encoding.toUpperCase() === 'B') return Buffer.from(text, 'base64').toString('utf8')
    const bytes: number[] = []
    for (let index = 0; index < text.length; index++) {
      const char = text[index]!
      if (char === '_') {
        bytes.push(32)
      } else if (char === '=' && /^[0-9A-Fa-f]{2}$/.test(text.slice(index + 1, index + 3))) {
        bytes.push(Number.parseInt(text.slice(index + 1, index + 3), 16))
        index += 2
      } else {
        bytes.push(char.charCodeAt(0))
      }
    }
    return Buffer.from(bytes).toString('utf8')
  }).replace(/\?=\s+=\?/g, '?==?')
}

export function extractLinks(mail: CapturedMail): string[] {
  const decoded = decodeQuotedPrintable(mail.raw).replace(/=3D/gi, '=')
  const matches = decoded.match(/https?:\/\/[^\s"'<>)]+/g) ?? []
  return matches
}
