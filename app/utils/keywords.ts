import type { ResumeLocale } from '../../shared/schemas/resume'

type Keyword = { zh: string, en: string }

/** 更新一种语言的关键词，并保持与另一种语言的对应关系；不会删掉另一种语言已填的内容。 */
export function mergeKeywords(old: Keyword[], words: string[], locale: ResumeLocale): Keyword[] {
  const filled = old.filter(keyword => keyword[locale])
  const blank = old.filter(keyword => !keyword[locale])
  // 数量不变视为修改文字，按位置对应
  if (words.length === filled.length) {
    return [...filled.map((keyword, index) => ({ ...keyword, [locale]: words[index]! })), ...blank]
  }
  const rest = [...filled]
  const matched = words.map((word) => {
    const index = rest.findIndex(keyword => keyword[locale] === word)
    return index < 0 ? undefined : rest.splice(index, 1)[0]
  })
  const lastMatch = matched.findLastIndex(Boolean)
  const merged = words.map((word, index) => {
    // 末尾新增的词对应尚未翻译的关键词，中间插入的是新词
    const target = matched[index] ?? (index > lastMatch ? blank.shift() : undefined) ?? { zh: '', en: '' }
    return { ...target, [locale]: word }
  })
  const removed = rest.map(keyword => ({ ...keyword, [locale]: '' }))
  return [...merged, ...blank, ...removed].filter(keyword => keyword.zh || keyword.en)
}
