import { UNIT_SEEDS, UNIT_BY_ID, cefrRank, type UnitSeed } from '../content/units'

/** 复习固定开销（分钟）：间隔重复不给砍 */
export const REVIEW_MIN = 5

/** 作业开销随每日预算伸缩：短预算不能把时间全给作业 */
export function homeworkMinutes(daily: number): number {
  return Math.max(4, Math.min(10, daily - 16))
}

export interface DayPlan {
  date: string
  unitIds: string[]
  minutes: number
  /** 因单个单元无法拆分而略微超出每日预算 */
  overBudget: boolean
}

export interface WeekPlanResult {
  days: DayPlan[]
  unitIds: string[]
  rationale: string
  level: string
  /** 实际使用的可排档位上限（同档内容不足时会顺延到下一档） */
  capLevel: string
  totalUnits: number
  leftover: number
  overBudgetDays: number
}

const RANK_TO_CEFR: Record<number, string> = { 1: 'A2', 2: 'B1', 3: 'B2' }

function dayKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/**
 * 拓扑排序：被依赖的在前。
 * 平级时按「CEFR 低 → 语法优先 → 原始顺序」，让 A2 语法点先于 B1 场景出现。
 */
function topoOrder(units: UnitSeed[]): UnitSeed[] {
  const allowed = new Set(units.map((u) => u.id))
  const order = new Map(units.map((u, i) => [u.id, i]))
  const indeg = new Map<string, number>()
  const children = new Map<string, string[]>()

  for (const u of units) indeg.set(u.id, 0)
  for (const u of units) {
    for (const dep of u.dependsOn) {
      if (!allowed.has(dep)) continue // 依赖不在本次集合，视为已具备
      indeg.set(u.id, (indeg.get(u.id) ?? 0) + 1)
      const list = children.get(dep) ?? []
      list.push(u.id)
      children.set(dep, list)
    }
  }

  const cmp = (a: UnitSeed, b: UnitSeed): number => {
    const r = cefrRank(a.cefr) - cefrRank(b.cefr)
    if (r !== 0) return r
    const g = (a.domain === 'grammar' ? 0 : 1) - (b.domain === 'grammar' ? 0 : 1)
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
        const child = UNIT_BY_ID.get(cid)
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
 * 确定性排课：不调用模型。
 *
 * 两条硬规则：
 * 1. 单个单元不可拆分。若它比今日教学预算大，仍然安排（保证有进展），
 *    但如实把 minutes 记为超预算，并由 overBudget 标出来。
 * 2. 同档位内容不足以填满一周时，自动放宽一档，避免出现空白天。
 */
export function buildWeek(opts: {
  level: string
  dailyMinutes: number
  startDate?: Date
  done?: Set<string>
  days?: number
}): WeekPlanResult {
  const { level } = opts
  const done = opts.done ?? new Set<string>()
  const dayCount = opts.days ?? 7
  const start = opts.startDate ?? new Date()
  const daily = Math.max(10, opts.dailyMinutes)

  const homework = homeworkMinutes(daily)
  const teachBudget = Math.max(8, daily - REVIEW_MIN - homework)

  const collect = (cap: number): UnitSeed[] =>
    topoOrder(UNIT_SEEDS.filter((u) => cefrRank(u.cefr) <= cap && !done.has(u.id)))

  const baseCap = cefrRank(level)
  let cap = baseCap
  let ordered = collect(cap)
  // 内容不够填一周，顺延一档
  if (ordered.length < dayCount && cap < 3) {
    cap = baseCap + 1
    ordered = collect(cap)
  }

  const days: DayPlan[] = []
  let idx = 0

  for (let d = 0; d < dayCount; d++) {
    const date = new Date(start)
    date.setDate(start.getDate() + d)
    const picked: string[] = []
    let used = 0
    while (idx < ordered.length) {
      const u = ordered[idx]
      // 已经有一个单元时，装不下就换天；一个都没有时强塞，保证有进展
      if (picked.length > 0 && used + u.estMinutes > teachBudget) break
      picked.push(u.id)
      used += u.estMinutes
      idx++
      if (used >= teachBudget) break
    }
    const minutes = picked.length > 0 ? REVIEW_MIN + homework + used : 0
    days.push({
      date: dayKey(date),
      unitIds: picked,
      minutes,
      overBudget: minutes > daily,
    })
  }

  const unitIds = days.flatMap((d) => d.unitIds)
  const leftover = ordered.length - idx
  const overDays = days.filter((d) => d.overBudget).length
  const grammarCount = unitIds.filter((id) => UNIT_BY_ID.get(id)?.domain === 'grammar').length
  const sceneCount = unitIds.length - grammarCount

  const parts: string[] = []
  parts.push(`摸底档位 ${level}。每天 ${daily} 分钟里，复习占 ${REVIEW_MIN} 分钟、作业占 ${homework} 分钟，剩 ${teachBudget} 分钟用于教学。`)
  if (cap > baseCap) {
    parts.push(`同档位内容不足一周，已顺延到 ${RANK_TO_CEFR[cap]} 档补齐。`)
  }
  parts.push(`本周排入 ${unitIds.length} 个单元（语法 ${grammarCount} 个、场景 ${sceneCount} 个）`)
  if (leftover > 0) parts.push(`，剩余 ${leftover} 个顺延到下周。`)
  else parts.push('。')
  if (overDays > 0) {
    parts.push(`其中 ${overDays} 天略超预算——单个单元最小也有 11 分钟，不可拆分。`)
  }

  return {
    days,
    unitIds,
    rationale: parts.join(''),
    level,
    capLevel: RANK_TO_CEFR[cap] ?? level,
    totalUnits: ordered.length,
    leftover,
    overBudgetDays: overDays,
  }
}
