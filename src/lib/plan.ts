import { levelRank, type SubjectPack, type UnitSeed } from '../subjects/types'

/** 复习固定开销（分钟）：间隔重复不给砍 */
export const REVIEW_MIN = 5

/** 作业开销随每日预算伸缩：短预算不能把时间全给作业 */
export function homeworkMinutes(daily: number): number {
  return Math.max(4, Math.min(10, daily - 16))
}

export interface QueueResult {
  /** 尚未完成的单元，已按教学顺序排好 */
  units: UnitSeed[]
  rationale: string
  capLevel: string
  /** 因档位裁剪而未纳入队列的单元数 */
  excluded: number
}

/**
 * 拓扑排序：被依赖的在前。
 * 平级时「档位低 → 概念/语法类优先 → 原始顺序」。
 */
function topoOrder(units: UnitSeed[], rankOf: (u: UnitSeed) => number): UnitSeed[] {
  const allowed = new Set(units.map((u) => u.id))
  const order = new Map(units.map((u, i) => [u.id, i]))
  const byId = new Map(units.map((u) => [u.id, u]))
  const indeg = new Map<string, number>()
  const children = new Map<string, string[]>()

  for (const u of units) indeg.set(u.id, 0)
  for (const u of units) {
    for (const dep of u.dependsOn) {
      if (!allowed.has(dep)) continue
      indeg.set(u.id, (indeg.get(u.id) ?? 0) + 1)
      const list = children.get(dep) ?? []
      list.push(u.id)
      children.set(dep, list)
    }
  }

  const conceptual = (u: UnitSeed) => (u.kind === 'grammar' || u.kind === 'premise' ? 0 : 1)
  const cmp = (a: UnitSeed, b: UnitSeed): number => {
    const r = rankOf(a) - rankOf(b)
    if (r !== 0) return r
    const g = conceptual(a) - conceptual(b)
    if (g !== 0) return g
    return (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)
  }

  const ready = units.filter((u) => (indeg.get(u.id) ?? 0) === 0).sort(cmp)
  const out: UnitSeed[] = []

  while (ready.length > 0) {
    const u = ready.shift() as UnitSeed
    out.push(u)
    for (const cid of children.get(u.id) ?? []) {
      const next = (indeg.get(cid) ?? 0) - 1
      indeg.set(cid, next)
      if (next === 0) {
        const child = byId.get(cid)
        if (child) {
          ready.push(child)
          ready.sort(cmp)
        }
      }
    }
  }

  if (out.length < units.length) {
    const seen = new Set(out.map((u) => u.id))
    out.push(...units.filter((u) => !seen.has(u.id)).sort(cmp))
  }
  return out
}

/**
 * 构建「剩余单元队列」。
 *
 * 这是排课的核心，也是「提前学下一天」免费成立的原因：
 * 队列本身就是「还没学的」。取一批、学完、再取，天然往下走，
 * 没有"第几天"这个概念，所以不存在"提前"这个问题。
 *
 * 档位裁剪：只取 ≤ 测出档位的单元。若该档剩余内容不足，
 * 自动放宽一档补齐，避免队列变空。
 */
export function buildQueue(
  pack: SubjectPack,
  level: string,
  done: Set<string>,
  minUnits = 3,
): QueueResult {
  const maxRank = Math.max(...pack.levels.map((l) => l.rank))
  const baseCap = levelRank(pack, level)
  const rankOf = (u: UnitSeed) => levelRank(pack, u.level)

  const collect = (cap: number): UnitSeed[] =>
    pack.units.filter((u) => rankOf(u) <= cap && !done.has(u.id))

  let cap = baseCap
  let pool = collect(cap)
  if (pool.length < minUnits && cap < maxRank) {
    cap = Math.min(maxRank, baseCap + 1)
    pool = collect(cap)
  }

  const ordered = topoOrder(pool, rankOf)
  const labelOf = (rank: number) => pack.levels.find((l) => l.rank === rank)?.label ?? level
  const excluded = pack.units.filter((u) => !done.has(u.id)).length - ordered.length

  const parts: string[] = []
  parts.push(`档位 ${level}，队列里还有 ${ordered.length} 个未学单元（${labelOf(cap)} 及以下）`)
  if (cap > baseCap) parts.push(`；同档位内容不足，已放宽到 ${labelOf(cap)} 补齐`)
  if (excluded > 0) parts.push(`；另有 ${excluded} 个更高档单元暂不安排`)
  parts.push('。')

  return { units: ordered, rationale: parts.join(''), capLevel: labelOf(cap), excluded }
}

export interface BatchPick {
  units: UnitSeed[]
  minutes: number
  usedMinutes: number
}

/**
 * 从队列头部取一批，凑满今日教学预算为止。
 * 单个单元大于预算时仍然取一个（保证有进展），并如实记账。
 */
export function pickBatch(units: UnitSeed[], dailyMinutes: number): BatchPick {
  const homework = homeworkMinutes(dailyMinutes)
  const budget = Math.max(8, dailyMinutes - REVIEW_MIN - homework)
  const picked: UnitSeed[] = []
  let used = 0

  for (const u of units) {
    if (picked.length > 0 && used + u.estMinutes > budget) break
    picked.push(u)
    used += u.estMinutes
    if (used >= budget) break
  }

  return {
    units: picked,
    usedMinutes: used,
    minutes: picked.length > 0 ? REVIEW_MIN + homework + used : 0,
  }
}
