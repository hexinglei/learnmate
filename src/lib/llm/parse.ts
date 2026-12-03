/**
 * 模型偶尔会用 ```json 包一层，或者前后带一句废话。
 * 这里做容错解析；仍失败则抛出可读错误。
 */
export function parseJsonLoose<T>(text: string): T {
  let s = text.trim()

  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (fence && fence[1]) s = fence[1].trim()

  const start = s.indexOf('{')
  const end = s.lastIndexOf('}')
  if (start >= 0 && end > start) s = s.slice(start, end + 1)

  try {
    return JSON.parse(s) as T
  } catch {
    throw new Error(`模型返回的不是合法 JSON：${text.slice(0, 160)}`)
  }
}
