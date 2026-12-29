import MarkdownIt from 'markdown-it'
import { BUILTIN_MODULE_TITLES, type BasicInfo, type ModuleType, type ResumeDocument, type ResumeLocale, type ResumeStyle } from '../../shared/schemas/resume'

/** 可分页的最小单位。预览、分享页和打印页都由同一组块渲染。 */
interface Contact { text: string, href?: string }

export type ResumeBlock = { key: string, keep?: boolean } & (
  | { kind: 'header', info: BasicInfo, contacts: Contact[][] }
  | { kind: 'heading', text: string }
  | { kind: 'item', title: string, subtitle: string, date: string, tags: string[], divided: boolean }
  | { kind: 'skill', category: string, keywords: string[] }
  | { kind: 'html', html: string }
)

export interface ResumeFlows {
  side: ResumeBlock[]
  main: ResumeBlock[]
}

/** creative 版式放在侧边栏的模块。 */
const SIDEBAR_MODULES: ModuleType[] = ['basic', 'skills', 'certificate', 'award']

// 禁用原始 HTML 和图片：分享页内容由用户填写，不能注入脚本或加载外部资源
const markdown = new MarkdownIt({ html: false, linkify: true, breaks: true }).disable('image')
markdown.renderer.rules.link_open = (tokens, index, options, _env, self) => {
  tokens[index]!.attrSet('target', '_blank')
  tokens[index]!.attrSet('rel', 'noopener noreferrer nofollow')
  return self.renderToken(tokens, index, options)
}

/** 把 Markdown 拆成段落、列表项等独立片段，便于跨页。 */
export function splitMarkdown(source: string): string[] {
  const tokens = markdown.parse(source, {})
  const render = (part: typeof tokens) => markdown.renderer.render(part, markdown.options, {})
  const pieces: string[] = []
  for (let start = 0; start < tokens.length;) {
    let end = start
    if (tokens[start]!.nesting === 1) {
      while (!(tokens[end]!.nesting === -1 && tokens[end]!.level === tokens[start]!.level)) end++
    }
    const group = tokens.slice(start, end + 1)
    const open = group[0]!
    if (open.type === 'bullet_list_open' || open.type === 'ordered_list_open') {
      let number = Number(open.attrGet('start') ?? 1)
      for (let from = 1; from < group.length - 1;) {
        let to = from
        while (!(group[to]!.type === 'list_item_close' && group[to]!.level === group[from]!.level)) to++
        const item = render(group.slice(from, to + 1))
        pieces.push(open.type === 'bullet_list_open' ? `<ul>${item}</ul>` : `<ol start="${number++}">${item}</ol>`)
        from = to + 1
      }
    } else {
      pieces.push(render(group))
    }
    start = end + 1
  }
  return pieces
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function formatDate(value: string | undefined, locale: ResumeLocale): string {
  if (!value) return ''
  if (value === 'present') return locale === 'zh' ? '至今' : 'Present'
  const [year, month] = value.split('-')
  if (!month) return year!
  return locale === 'zh' ? `${year}.${month}` : `${MONTHS[Number(month) - 1] ?? month} ${year}`
}

export function formatRange(start: string | undefined, end: string | undefined, locale: ResumeLocale): string {
  return [formatDate(start, locale), formatDate(end, locale)].filter(Boolean).join(' – ')
}

/** 估算文字宽度（单位为字号），中文按 1、其他按 0.55。 */
const textWidth = (text: string) => [...text].reduce((sum, char) => sum + (char > '\u2E7F' ? 1 : 0.55), 0)

/** 联系方式分行：电话、邮箱、所在地在前，链接另起一行；一行放不下时拆开，避免分隔线落在行首。 */
function contactRows(groups: Contact[][]): Contact[][] {
  const rows: Contact[][] = []
  for (const group of groups) {
    let width = Infinity
    for (const contact of group) {
      const next = textWidth(contact.text) + 2
      if (width + next > 34) {
        rows.push([])
        width = 0
      }
      rows.at(-1)!.push(contact)
      width += next
    }
  }
  return rows
}

const stripProtocol = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')

/** 按当前语言生成块。没有该语言内容的条目和模块直接跳过，不混入另一种语言。 */
export function buildFlows(document: ResumeDocument, locale: ResumeLocale): ResumeFlows {
  const flows: ResumeFlows = { side: [], main: [] }
  for (const module of document.modules) {
    if (!module.visible) continue
    const target = document.template === 'creative' && SIDEBAR_MODULES.includes(module.type) ? flows.side : flows.main

    if (module.type === 'basic') {
      const info = module.items[0]
      if (!info) continue
      const usable = (contacts: Contact[]) => contacts.filter(contact => contact.text).map(contact => ({
        text: contact.text,
        href: /^(https?:\/\/|mailto:)/.test(contact.href ?? '') ? contact.href : undefined
      }))
      const contacts = contactRows([
        usable([{ text: info.phone }, { text: info.email, href: info.email && `mailto:${info.email}` }, { text: info.location[locale] }]),
        usable([
          { text: stripProtocol(info.website), href: info.website },
          ...info.links.map(link => ({ text: link.label[locale] || stripProtocol(link.url), href: link.url }))
        ])
      ])
      target.push({ key: module.id, kind: 'header', info, contacts })
      continue
    }

    const blocks: ResumeBlock[] = []
    for (const item of module.items) {
      if (!item.visible) continue
      const key = `${module.id}/${item.id}`
      let title = ''
      let subtitle = ''
      let date = ''
      let tags: string[] = []
      let body = ''
      if ('school' in item) {
        title = item.school[locale]
        subtitle = [item.major[locale], item.degree[locale]].filter(Boolean).join(' · ')
        date = formatRange(item.startDate, item.endDate, locale)
        body = item.description[locale]
      } else if ('organization' in item) {
        title = item.organization[locale]
        subtitle = item.role[locale]
        date = formatRange(item.startDate, item.endDate, locale)
        tags = item.tags
        body = item.description[locale]
      } else if ('issuer' in item) {
        title = item.title[locale]
        subtitle = item.issuer[locale]
        date = formatDate(item.date, locale)
        body = item.description[locale]
      } else if ('category' in item) {
        const keywords = item.keywords.map(keyword => keyword[locale]).filter(Boolean)
        if (item.category[locale] || keywords.length) {
          blocks.push({ key, kind: 'skill', category: item.category[locale], keywords })
        }
        body = item.description[locale]
      } else {
        title = item.heading[locale]
        body = item.content[locale]
      }

      const pieces = body.trim() ? splitMarkdown(body) : []
      if (title || subtitle || (pieces.length && (date || tags.length))) {
        blocks.push({ key, kind: 'item', title, subtitle, date, tags, divided: blocks.length > 0, keep: pieces.length > 0 })
      }
      pieces.forEach((html, index) => blocks.push({ key: `${key}/${index}`, kind: 'html', html }))
    }
    if (!blocks.length) continue
    const text = module.title[locale] || (module.type === 'custom' ? '' : BUILTIN_MODULE_TITLES[module.type][locale])
    if (text) target.push({ key: module.id, kind: 'heading', text, keep: true })
    target.push(...blocks)
  }
  return flows
}

export function effectiveStyle(document: ResumeDocument, locale: ResumeLocale): ResumeStyle {
  return { ...document.style, ...document.styleOverrides?.[locale] }
}

/** 所有样式都通过 CSS 变量生效，智能一页可以直接改变量后同步测量。 */
export function styleVariables(style: ResumeStyle): Record<string, string> {
  return {
    '--rz-theme': style.themeColor,
    '--rz-font': `${style.fontSize}px`,
    '--rz-heading': `${style.headingFontSize}px`,
    '--rz-line': String(style.lineHeight),
    '--rz-gap': `${style.moduleGap}px`,
    '--rz-top': `${style.marginTop}px`,
    '--rz-right': `${style.marginRight}px`,
    '--rz-bottom': `${style.marginBottom}px`,
    '--rz-left': `${style.marginLeft}px`,
    '--rz-divider': style.divider ? '1' : '0',
    '--rz-avatar': String(style.avatarScale),
    '--rz-side': `${style.sidebarWidth}%`,
    '--rz-side-color': style.sidebarColor
  }
}
