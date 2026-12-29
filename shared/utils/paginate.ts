export interface MeasuredBlock {
  height: number
  /** 标题等不应孤立在页尾的块 */
  keepWithNext?: boolean
}

/** 返回每页包含的块下标。单个超高块独占一页，由上层继续拆分。 */
export function paginate(blocks: MeasuredBlock[], pageHeight: number): number[][] {
  if (!(pageHeight > 0)) throw new RangeError('pageHeight 必须大于 0')
  const pages: number[][] = []
  let page: number[] = []
  let used = 0

  for (let start = 0; start < blocks.length;) {
    let end = start
    while (blocks[end]!.keepWithNext && end + 1 < blocks.length) end++
    const group = blocks.slice(start, end + 1)
    let height = group.reduce((sum, block) => sum + block.height, 0)
    if (group.length > 1 && height > pageHeight) {
      // 整组放不进一页时只能拆开，否则末尾内容会被裁掉
      end = start
      height = group[0]!.height
    }

    if (page.length && used + height > pageHeight) {
      pages.push(page)
      page = []
      used = 0
    }
    for (let index = start; index <= end; index++) page.push(index)
    used += height
    start = end + 1
  }
  if (page.length) pages.push(page)
  return pages
}
