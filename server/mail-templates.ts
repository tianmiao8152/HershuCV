import { BRAND } from '../shared/brand'

export interface MailContent {
  subject: string
  text: string
  html: string
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]!)
}

function button(url: string, label: string) {
  const safe = escapeHtml(url)
  return `<p style="margin:24px 0"><a href="${safe}" style="display:inline-block;padding:10px 20px;border-radius:6px;background:#0f6cbd;color:#fff;text-decoration:none">${escapeHtml(label)}</a></p>`
}

export function verificationEmail(options: { name: string, url: string }): MailContent {
  const name = options.name || '用户'
  return {
    subject: `验证你的${BRAND.shortName}邮箱`,
    text: `${name}，你好：\n\n请打开以下链接验证邮箱：\n${options.url}\n\n链接 1 小时内有效。如果不是你本人操作，可忽略此邮件。\n\nHello ${name}, please verify your email: ${options.url}`,
    html: `<div style="font-family:system-ui,sans-serif;line-height:1.6;color:#1f2937">
<p>${escapeHtml(name)}，你好：</p>
<p>请点击下面的按钮验证你的${BRAND.shortName}邮箱，链接 1 小时内有效。</p>
${button(options.url, '验证邮箱')}
<p>如果按钮无法点击，请复制此链接到浏览器打开：<br>${escapeHtml(options.url)}</p>
<p style="color:#6b7280;font-size:13px">如果不是你本人操作，可忽略此邮件。</p>
</div>`
  }
}

export function passwordResetEmail(options: { name: string, url: string }): MailContent {
  const name = options.name || '用户'
  return {
    subject: `重置你的${BRAND.shortName}密码`,
    text: `${name}，你好：\n\n请打开以下链接重置密码：\n${options.url}\n\n链接 1 小时内有效。如果不是你本人操作，请忽略此邮件。`,
    html: `<div style="font-family:system-ui,sans-serif;line-height:1.6;color:#1f2937">
<p>${escapeHtml(name)}，你好：</p>
<p>请点击下面的按钮重置密码，链接 1 小时内有效。</p>
${button(options.url, '重置密码')}
<p>如果按钮无法点击，请复制此链接到浏览器打开：<br>${escapeHtml(options.url)}</p>
<p style="color:#6b7280;font-size:13px">如果不是你本人操作，请忽略此邮件。</p>
</div>`
  }
}
