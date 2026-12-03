import { db, type Card } from './db'
import { UNIT_BY_ID, type UnitSeed } from '../content/units'

export type Grade = 'again' | 'good' | 'easy'

const DAY = 86_400_000
/** 「忘了」之后 10 分钟就再来一次 */
const RELEARN_MS = 10 * 60 * 1000

export function cardsForUnit(unit: UnitSeed, now = Date.now()): Card[] {
  return unit.items.map((it, i) => ({
    id: `c-${unit.id}-${i}`,
    unitId: unit.id,
    front: it.zh,
    back: it.en,
    note: [it.note, it.wrong ? `常见错法：${it.wrong}` : ''].filter(Boolean).join(' · '),
    source: unit.source,
    due: now,
    interval: 0,
    ease: 2.5,
    reps: 0,
    lapses: 0,
  }))
}

/** 幂等：只补不存在的卡。教学前调用，保证当天教过的内容能进复习池。 */
export async function ensureCards(unitIds: string[], now = Date.now()): Promise<number> {
  let added = 0
  for (const id of unitIds) {
    const unit = UNIT_BY_ID.get(id)
    if (!unit) continue
    const draft = cardsForUnit(unit, now)
    const existing = await db.cards.bulkGet(draft.map((c) => c.id))
    const fresh = draft.filter((_, i) => !existing[i])
    if (fresh.length > 0) {
      await db.cards.bulkPut(fresh)
      added += fresh.length
    }
  }
  return added
}

export async function dueCards(now = Date.now(), limit = 12): Promise<Card[]> {
  const all = await db.cards.where('due').belowOrEqual(now).toArray()
  return all.sort((a, b) => a.due - b.due).slice(0, limit)
}

/**
 * SM-2 简化版。
 * 三档：again（忘了）/ good（想起来了）/ easy（太简单）。
 * 关键取舍：easy 不只拉长间隔，还要提高 ease——否则"简单"的卡会反复出现。
 */
export function applyGrade(card: Card, grade: Grade, now = Date.now()): Card {
  const next: Card = { ...card }

  if (grade === 'again') {
    next.lapses = card.lapses + 1
    next.reps = 0
    next.interval = 0
    next.ease = Math.max(1.3, card.ease - 0.2)
    next.due = now + RELEARN_MS
    return next
  }

  next.reps = card.reps + 1
  if (grade === 'good') {
    next.interval = next.reps === 1 ? 1 : Math.max(1, Math.round(card.interval * card.ease))
  } else {
    next.ease = Math.min(3.0, card.ease + 0.15)
    next.interval =
      next.reps === 1 ? 2 : Math.max(2, Math.round(card.interval * next.ease * 1.3))
  }
  next.due = now + next.interval * DAY
  return next
}

export async function gradeCard(id: string, grade: Grade, now = Date.now()): Promise<void> {
  const card = await db.cards.get(id)
  if (!card) return
  await db.cards.put(applyGrade(card, grade, now))
}

export async function cardStats(): Promise<{ total: number; due: number; mastered: number }> {
  const all = await db.cards.toArray()
  const now = Date.now()
  return {
    total: all.length,
    due: all.filter((c) => c.due <= now).length,
    mastered: all.filter((c) => c.interval >= 21).length,
  }
}
