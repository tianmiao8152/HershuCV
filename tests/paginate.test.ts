import { describe, expect, it } from 'vitest'
import { paginate } from '../shared/utils/paginate'

const block = (height: number, keepWithNext = false) => ({ height, keepWithNext })

describe('paginate', () => {
  it('恰好放满时不换页，超出才换页', () => {
    expect(paginate([block(50), block(50)], 100)).toEqual([[0, 1]])
    expect(paginate([block(50), block(51)], 100)).toEqual([[0], [1]])
  })

  it('标题不孤立在页尾', () => {
    expect(paginate([block(80), block(10, true), block(20)], 100)).toEqual([[0], [1, 2]])
  })

  it('末尾标题与超高块不会丢失或死循环', () => {
    expect(paginate([block(300), block(10, true)], 100)).toEqual([[0], [1]])
  })

  it('标题与后续内容合计超过一页时拆开，不裁掉内容', () => {
    expect(paginate([block(60, true), block(60)], 100)).toEqual([[0], [1]])
  })

  it('空内容与非法页高', () => {
    expect(paginate([], 100)).toEqual([])
    expect(() => paginate([block(1)], 0)).toThrow(RangeError)
  })
})
