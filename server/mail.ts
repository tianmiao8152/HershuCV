import nodemailer from 'nodemailer'
import type { SmtpConfig } from './config'
import { passwordResetEmail, verificationEmail } from './mail-templates'

export interface Mailer {
  sendVerification(to: string, name: string, url: string): Promise<void>
  sendPasswordReset(to: string, name: string, url: string): Promise<void>
}

export function createMailer(smtp: SmtpConfig): Mailer {
  const transport = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    // 有账号密码时必须加密传输，避免 STARTTLS 被降级后泄露凭据
    requireTLS: !smtp.secure && !!smtp.user,
    auth: smtp.user ? { user: smtp.user, pass: smtp.password } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000
  })

  async function send(to: string, content: { subject: string, text: string, html: string }) {
    await transport.sendMail({
      from: smtp.from,
      to,
      subject: content.subject,
      text: content.text,
      html: content.html
    })
  }

  return {
    async sendVerification(to, name, url) {
      await send(to, verificationEmail({ name, url }))
    },
    async sendPasswordReset(to, name, url) {
      await send(to, passwordResetEmail({ name, url }))
    }
  }
}
