/** 键顺序固定的 JSON，用于比较内容（PostgreSQL 的 jsonb 会改变键顺序）。 */
export function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1)))
    : item)
}
