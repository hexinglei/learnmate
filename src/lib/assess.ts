import { UNIT_SEEDS, type Cefr, type PhraseItem, type UnitSeed } from '../content/units'

export interface ChoiceQuestion {
  id: string
  unitId: string
  unitTitle: string
  cefr: Cefr
  /** 中文题干 */
  prompt: string
  options: string[]
  answerIndex: number
  /** 答完后显示的说明 */
  note: string
  tags: string[]
}

function mulberry32(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface PoolItem {
  unit: UnitSeed
  item: PhraseItem
}

function poolByLevel(): Map<Cefr, PoolItem[]> {
  const m = new Map<Cefr, PoolItem[]>()
  for (const unit of UNIT_SEEDS) {
    for (const item of unit.items) {
      const list = m.get(unit.cefr) ?? []
      list.push({ unit, item })
      m.set(unit.cefr, list)
    }
  }
  return m
}

/**
 * 生成摸底题：全客观题，本地判分，不调用模型。
 *
 * PLAN.md §8.2 的硬要求：摸底判错一次，整条学习路径全歪且用户无从察觉。
 * 所以这里只用「四选一」，且干扰项都来自本单元或同档位的真实句式。
 */
export function buildAssessment(perStage = 4): ChoiceQuestion[] {
  const pools = poolByLevel()
  const levels: Cefr[] = ['A2', 'B1', 'B2']
  const questions: ChoiceQuestion[] = []
  let seed = 20261128

  for (const level of levels) {
    const pool = pools.get(level) ?? []
    if (pool.length === 0) continue

    // 跨单元取样，避免同一个场景连出多题
    const byUnit = new Map<string, PoolItem[]>()
    for (const p of pool) {
      const list = byUnit.get(p.unit.id) ?? []
      list.push(p)
      byUnit.set(p.unit.id, list)
    }
    const unitIds = [...byUnit.keys()]
    const picked: PoolItem[] = []
    for (let i = 0; i < perStage && unitIds.length > 0; i++) {
      const uIdx = Math.floor(mulberry32(seed + i)() * unitIds.length)
      const uid = unitIds.splice(uIdx, 1)[0]
      const items = byUnit.get(uid) ?? []
      if (items.length === 0) continue
      const iIdx = Math.floor(mulberry32(seed + i * 31)() * items.length)
      picked.push(items[iIdx])
    }
    seed += 977

    for (let i = 0; i < picked.length; i++) {
      const { unit, item } = picked[i]
      const rnd = mulberry32(seed + i * 17)

      // 干扰项优先取同单元，其次同档位其他单元
      const sameUnit = unit.items.filter((x) => x.en !== item.en).map((x) => x.en)
      const sameLevel = pool.filter((p) => p.item.en !== item.en).map((p) => p.item.en)

      const distractors: string[] = []
      const takeFrom = (src: string[]) => {
        const shuffled = [...src].sort(() => rnd() - 0.5)
        for (const s of shuffled) {
          if (distractors.length >= 3) break
          if (s === item.en) continue
          if (distractors.includes(s)) continue
          distractors.push(s)
        }
      }
      takeFrom(sameUnit)
      takeFrom(sameLevel)

      const options = [item.en, ...distractors.slice(0, 3)]
      // 确定性洗牌
      for (let k = options.length - 1; k > 0; k--) {
        const j = Math.floor(rnd() * (k + 1))
        const tmp = options[k]
        options[k] = options[j]
        options[j] = tmp
      }

      questions.push({
        id: `q-${level}-${unit.id}-${i}`,
        unitId: unit.id,
        unitTitle: unit.title,
        cefr: level,
        prompt: item.zh,
        options,
        answerIndex: options.indexOf(item.en),
        note: [item.note, item.wrong ? `常见错法：${item.wrong}` : ''].filter(Boolean).join(' · '),
        tags: item.tags,
      })
    }
  }

  return questions
}

export interface StageResult {
  level: 'A2' | 'B1' | 'B2'
  perStage: { cefr: Cefr; correct: number; total: number }[]
}

/**
 * 三段自适应判定：
 * - A2 段答对 ≥ 一半才进入 B1 段，否则定为 A2
 * - B1 段答对 ≥ 一半才进入 B2 段，否则定为 B1
 * - B2 段答对 ≥ 3/4 才定为 B2，否则仍定 B1
 */
export function decideLevel(perStage: { cefr: Cefr; correct: number; total: number }[]): StageResult['level'] {
  const get = (c: Cefr) => perStage.find((s) => s.cefr === c)
  const a2 = get('A2')
  const b1 = get('B1')
  const b2 = get('B2')

  if (!a2 || a2.total === 0) return 'B1'
  if (a2.correct * 2 < a2.total) return 'A2'
  if (!b1 || b1.total === 0) return 'B1'
  if (b1.correct * 2 < b1.total) return 'B1'
  if (!b2 || b2.total === 0) return 'B1'
  return b2.correct * 4 >= b2.total * 3 ? 'B2' : 'B1'
}

export const LEVEL_LABEL: Record<string, string> = {
  A2: 'A2 · 能应对高频固定场景，句子还比较短',
  B1: 'B1 · 能表达观点与协商，地道度不足',
  B2: 'B2 · 能在讨论中讲权衡与反驳',
}
