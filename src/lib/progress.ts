import { db, type Attempt } from './db'

/**
 * 写入作答记录，并把 errorTags 聚合进错题画像。
 * 画像按学习线隔离：键是 `${trackId}::${tag}`，
 * 英语的 tense 和评测的 contamination 不会互相污染。
 */
export async function recordAttempts(rows: Attempt[]): Promise<void> {
  if (rows.length === 0) return
  await db.attempts.bulkPut(rows)

  const agg = new Map<string, { trackId: string; tag: string; ids: string[] }>()
  for (const r of rows) {
    for (const tag of r.errorTags) {
      const key = `${r.trackId}::${tag}`
      const cur = agg.get(key) ?? { trackId: r.trackId, tag, ids: [] }
      cur.ids.push(r.id)
      agg.set(key, cur)
    }
  }
  if (agg.size === 0) return

  const now = Date.now()
  await db.transaction('rw', db.errorStats, async () => {
    for (const [key, v] of agg) {
      const prev = await db.errorStats.get(key)
      await db.errorStats.put({
        key,
        trackId: v.trackId,
        tag: v.tag,
        count: (prev?.count ?? 0) + v.ids.length,
        lastAt: now,
        sampleAttemptIds: [...(prev?.sampleAttemptIds ?? []), ...v.ids].slice(-5),
      })
    }
  })
}

/** 取某条学习线的错题画像 Top N，供教学提示与今日页使用 */
export async function topErrorTags(
  trackId: string,
  n = 5,
): Promise<{ tag: string; count: number }[]> {
  const all = await db.errorStats.where('trackId').equals(trackId).toArray()
  return all
    .sort((a, b) => b.count - a.count || b.lastAt - a.lastAt)
    .slice(0, n)
    .map((e) => ({ tag: e.tag, count: e.count }))
}
