import { paginate } from '../../shared/utils/paginate'
import type { ResumeStyle, ResumeStyleOverride } from '../../shared/schemas/resume'
import { styleVariables, type ResumeBlock, type ResumeFlows } from './resume-blocks'

/** A4 高度（CSS 像素），留 1px 余量抵消小数误差。 */
const PAGE_HEIGHT = 297 / 25.4 * 96 - 1

export type ResumePage = ResumeFlows

type FlowName = keyof ResumeFlows
const FLOWS: FlowName[] = ['side', 'main']

const columnOf = (sheet: HTMLElement, flow: FlowName) => sheet.querySelector<HTMLElement>(`[data-flow="${flow}"]`)
const heightOf = (element: Element) => element.getBoundingClientRect().height
const availableHeight = (style: ResumeStyle) => PAGE_HEIGHT - style.marginTop - style.marginBottom

/** 测量隐藏容器中的块并分页；超过一页的正文按行拆开，保证内容不会被裁掉。 */
export function layoutPages(sheet: HTMLElement, flows: ResumeFlows, style: ResumeStyle): ResumePage[] {
  const available = availableHeight(style)
  const pages: ResumePage[] = []
  for (const flow of FLOWS) {
    const column = columnOf(sheet, flow)
    if (!column) continue
    const elements = [...column.children] as HTMLElement[]
    const blocks: ResumeBlock[] = []
    const measured: { height: number, keepWithNext?: boolean }[] = []
    let kept = 0
    flows[flow].forEach((block, index) => {
      const element = elements[index]
      if (!element) return
      const height = heightOf(element)
      if (block.kind === 'html' && kept + height > available) {
        splitHtml(element, available - kept, available).forEach((piece, part) => {
          blocks.push({ key: `${block.key}#${part}`, kind: 'html', html: piece.html })
          measured.push({ height: piece.height })
        })
      } else {
        blocks.push(block)
        measured.push({ height, keepWithNext: block.keep })
      }
      kept = block.keep ? kept + height : 0
    })
    paginate(measured, available).forEach((indexes, page) => {
      pages[page] ??= { side: [], main: [] }
      pages[page][flow] = indexes.map(index => blocks[index]!)
    })
  }
  return pages.length ? pages : [{ side: [], main: [] }]
}

/** 在文字的换行处把一个块拆成多段；第一段可用高度可能更小（前面有标题）。 */
function splitHtml(source: HTMLElement, first: number, rest: number): { html: string, height: number }[] {
  const probe = source.cloneNode(true) as HTMLElement
  source.parentElement!.append(probe)
  const pieces: { html: string, height: number }[] = []
  try {
    const line = Number.parseFloat(getComputedStyle(probe).lineHeight) || 24
    // 标题后剩余空间太小就从新的一页开始
    let limit = first >= line * 3 ? first : rest
    for (;;) {
      const height = heightOf(probe)
      const cut = height > limit ? findCut(probe, limit - line) : null
      if (!cut) {
        pieces.push({ html: probe.innerHTML, height })
        return pieces
      }
      const tail = document.createRange()
      tail.setStart(cut.node, cut.offset)
      tail.setEnd(probe, probe.childNodes.length)
      const remaining = tail.extractContents()
      for (let element = remaining.firstElementChild; element; element = element.firstElementChild) {
        if (element.tagName === 'LI') element.classList.add('rz-continued')
      }
      pieces.push({ html: probe.innerHTML, height: heightOf(probe) })
      probe.replaceChildren(remaining)
      limit = rest
    }
  } finally {
    probe.remove()
  }
}

/** 二分查找高度限制内能放下的最后一个字符位置。 */
function findCut(root: HTMLElement, limit: number): { node: Text, offset: number } | null {
  const nodes: { node: Text, start: number }[] = []
  let total = 0
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    nodes.push({ node, start: total })
    total += node.length
  }
  const locate = (position: number) => {
    const entry = nodes.findLast(item => item.start <= position)!
    return { node: entry.node, offset: position - entry.start }
  }
  const top = root.getBoundingClientRect().top
  const range = document.createRange()
  let low = 0
  let high = total
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    const { node, offset } = locate(middle)
    range.setStart(node, Math.max(0, offset - 1))
    range.setEnd(node, offset)
    const rect = range.getBoundingClientRect()
    if (rect.height && rect.bottom - top > limit) high = middle - 1
    else low = middle
  }
  if (low <= 0 || low >= total) return null
  const cut = locate(low)
  // 不从代理对中间切开
  if (/[\uDC00-\uDFFF]/.test(cut.node.data[cut.offset] ?? '') && cut.offset > 0) cut.offset--
  return cut.offset === 0 && cut.node === nodes[0]!.node ? null : cut
}

type FitKey = Exclude<keyof ResumeStyle, 'themeColor' | 'sidebarColor' | 'sidebarWidth'>

/** 智能一页的调整顺序与可读性下限。 */
export const FIT_STEPS: { keys: FitKey[], min: number, step: number }[] = [
  { keys: ['moduleGap'], min: 8, step: 2 },
  { keys: ['lineHeight'], min: 1.25, step: 0.05 },
  { keys: ['marginTop', 'marginRight', 'marginBottom', 'marginLeft'], min: 20, step: 2 },
  { keys: ['divider'], min: 0, step: 1 },
  { keys: ['avatarScale'], min: 0.7, step: 0.1 },
  { keys: ['fontSize'], min: 11, step: 0.5 },
  { keys: ['headingFontSize'], min: 13, step: 0.5 }
]

export interface FitResult {
  fits: boolean
  overrides: ResumeStyleOverride
  /** 到下限后仍超出的大致行数 */
  overflowLines: number
}

/** 依次压缩样式，每一步都重新测量，放得下就停止。 */
export function fitOnePage(sheet: HTMLElement, base: ResumeStyle): FitResult {
  const style = { ...base }
  const overflow = () => {
    for (const [name, value] of Object.entries(styleVariables(style))) sheet.style.setProperty(name, value)
    return Math.max(...FLOWS.map((flow) => {
      const column = columnOf(sheet, flow)
      return column ? [...column.children].reduce((sum, child) => sum + heightOf(child), 0) : 0
    })) - availableHeight(style)
  }
  const overrides: ResumeStyleOverride = {}
  let excess = overflow()
  for (const { keys, min, step } of FIT_STEPS) {
    while (excess > 0) {
      let changed = false
      for (const key of keys) {
        if (key === 'divider') {
          if (!style.divider) continue
          style.divider = overrides.divider = false
        } else {
          if (style[key] <= min) continue
          style[key] = overrides[key] = Math.max(min, Math.round((style[key] - step) * 100) / 100)
        }
        changed = true
      }
      if (!changed) break
      excess = overflow()
    }
  }
  const result = { fits: excess <= 0, overrides, overflowLines: excess > 0 ? Math.ceil(excess / (style.fontSize * style.lineHeight)) : 0 }
  for (const [name, value] of Object.entries(styleVariables(base))) sheet.style.setProperty(name, value)
  return result
}
