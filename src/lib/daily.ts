import {
  db,
  newId,
  shiftDay,
  todayKey,
  type Plan,
  type StudyLog,
  type Track,
} from './db'
import { getSubject } from '../subjects'
import { buildQueue, homeworkMinutes, pickBatch, REVIEW_MIN } from './plan'
import { levelLabel, type SubjectPack, type UnitSeed } from '../subjects/types'

export interface TrackBatch {
  track: Track
  pack: SubjectPack
  units: UnitSeed[]
  /** 这一批的预计总分钟数 */
  minutes: number
  /** 队列里剩余（含本批）的单元数 */
  remaining: number
  doneCount: number
  hasMore: boolean
  streak: number
  debtMinutes: number
  dueCards: number
}

export async function doneUnitIds(trackId: string): Promise<Set<string>> {
  const rows = await db.unitProgress.where('trackId').equals(trackId).toArray()
  return new Set(rows.filter((r) => r.status === 'done').map((r) => r.unitId))
}

export async function markUnitsDone(
  trackId: string,
  unitIds: string[],
  minutesSpent: number,
): Promise<void> {
  const now = Date.now()
  const per = unitIds.length > 0 ? Math.round(minutesSpent / unitIds.length) : 0
  await db.unitProgress.bulkPut(
    unitIds.map((unitId) => ({
      id: `${trackId}:${unitId}`,
      trackId,
      unitId,
      status: 'done' as const,
      doneAt: now,
      minutesSpent: per,
    })),
  )
}

export function computeStreak(logs: StudyLog[], today = todayKey()): number {
  const settled = new Set(logs.filter((l) => l.settled).map((l) => l.date))
  let d = today
  // 今天还没结算时，从昨天往前数，不清零
  if (!settled.has(d)) d = shiftDay(d, -1)
  let streak = 0
  while (settled.has(d)) {
    streak++
    d = shiftDay(d, -1)
  }
  return streak
}

/** 欠账 = 今天之前连续没完成的天数 × 每日预算 */
export function computeDebt(logs: StudyLog[], track: Track, today = todayKey()): number {
  const settled = new Set(logs.filter((l) => l.settled).map((l) => l.date))
  let d = shiftDay(today, -1)
  let missed = 0
  while (missed < 30 && !settled.has(d)) {
    missed++
    d = shiftDay(d, -1)
  }
  return missed * track.dailyMinutes
}

export async function dueCardCount(trackId: string, now = Date.now()): Promise<number> {
  const rows = await db.cards.where('due').belowOrEqual(now).toArray()
  return rows.filter((c) => c.trackId === trackId).length
}

export async function savePlan(track: Track, queue: { units: UnitSeed[]; rationale: string; capLevel: string }): Promise<Plan> {
  const now = Date.now()
  const plan: Plan = {
    id: track.id,
    trackId: track.id,
    unitIds: queue.units.map((u) => u.id),
    rationale: queue.rationale,
    capLevel: queue.capLevel,
    status: 'active',
    createdAt: now,
  }
  await db.plans.put(plan)
  return plan
}

/**
 * 计算某条学习线「现在该学的一批」。
 *
 * 关键点：不读日期，只读队列和进度。
 * 所以「今天学完继续学」= 再调一次这个函数，拿到的自然是下一批。
 */
export async function batchForTrack(track: Track): Promise<TrackBatch | null> {
  const pack = getSubject(track.subjectId)
  if (!pack) return null

  const done = await doneUnitIds(track.id)
  const level = track.levelMeasured ?? pack.levels[0]?.id ?? ''
  const queue = buildQueue(pack, level, done)
  await savePlan(track, queue)

  const batch = pickBatch(queue.units, track.dailyMinutes)
  const logs = await db.studyLogs.where('trackId').equals(track.id).toArray()

  return {
    track,
    pack,
    units: batch.units,
    minutes: batch.minutes,
    remaining: queue.units.length,
    doneCount: done.size,
    hasMore: queue.units.length > batch.units.length,
    streak: computeStreak(logs),
    debtMinutes: computeDebt(logs, track),
    dueCards: await dueCardCount(track.id),
  }
}

export async function logStudy(args: {
  track: Track
  unitIds: string[]
  minutes: number
  correctRate: number
}): Promise<void> {
  const log: StudyLog = {
    id: newId('log'),
    trackId: args.track.id,
    date: todayKey(),
    unitIds: args.unitIds,
    minutes: args.minutes,
    correctRate: args.correctRate,
    settled: true,
    createdAt: Date.now(),
  }
  await db.studyLogs.put(log)
}

/** 今日页顶部的一句提示 */
export function batchSummary(b: TrackBatch): string {
  const lvl = levelLabel(b.pack, b.track.levelMeasured ?? b.pack.levels[0]?.id ?? '')
  if (b.units.length === 0) {
    return `内容学完了（${lvl} 及以下已无未学单元）`
  }
  const hw = homeworkMinutes(b.track.dailyMinutes)
  return `${lvl} · ${b.units.length} 个单元 · 约 ${REVIEW_MIN} + ${b.units.reduce((s, u) => s + u.estMinutes, 0)} + ${hw} 分钟`
}
