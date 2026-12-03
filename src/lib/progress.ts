import { db, type Attempt } from './db'

export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/**
 * 写入作答记录，并把 errorTags 聚合进错题画像。
 *
 * errorStats 是整个系统的核心资产：它同时喂给
 * ① 明日计划 ② 档案摘要 ③ 教学内容生成。见 PLAN.md §5.3。
 */
export async function recordAttempts(rows: Attempt[]): Promise<void> {
  if (rows.length === 0) return
  await db.attempts.bulkPut(rows)

  const agg = new Map<string, string[]>()
  for (const r of rows) {
    for (const tag of r.errorTags) {
      const list = agg.get(tag) ?? []
      list.push(r.id)
      agg.set(tag, list)
    }
  }
  if (agg.size === 0) return

  const now = Date.now()
  await db.transaction('rw', db.errorStats, async () => {
    for (const [tag, ids] of agg) {
      const prev = await db.errorStats.get(tag)
      const samples = [...(prev?.sampleAttemptIds ?? []), ...ids].slice(-5)
      await db.errorStats.put({
        tag,
        count: (prev?.count ?? 0) + ids.length,
        lastAt: now,
        sampleAttemptIds: samples,
      })
    }
  })
}

/** 取错题画像 Top N，供档案与教学提示使用 */
export async function topErrorTags(n = 8): Promise<{ tag: string; count: number }[]> {
  const all = await db.errorStats.toArray()
  return all
    .sort((a, b) => b.count - a.count || b.lastAt - a.lastAt)
    .slice(0, n)
    .map((e) => ({ tag: e.tag, count: e.count }))
}
