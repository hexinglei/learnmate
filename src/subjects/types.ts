import type { QuestionType } from '../lib/db'

/* ─────────── 内容单元（科目无关） ─────────── */

export interface ItemSeed {
  /** 面向学习者的问题 / 场景（英语：中文意思） */
  prompt: string
  /** 正确答案（英语：英文句式） */
  answer: string
  /** 为什么这么说 */
  note?: string
  /** 常见错法 */
  wrong?: string
  tags: string[]
}

export interface UnitSeed {
  id: string
  /** 科目自定义分类：grammar / scene / concept / mechanism … */
  kind: string
  title: string
  /** 科目自定义档位：A2/B1/B2 或 L0..L3 */
  level: string
  dependsOn: string[]
  estMinutes: number
  source: { label: string; url?: string }
  intro: string
  items: ItemSeed[]
}

/* ─────────── 科目的元信息 ─────────── */

export interface LevelDef {
  id: string
  label: string
  rank: number
  blurb: string
}

export interface GoalDef {
  kind: string
  title: string
  desc: string
}

export interface QuizQuestion {
  id: string
  unitId: string
  unitTitle: string
  level: string
  prompt: string
  options: string[]
  answerIndex: number
  note: string
  tags: string[]
}

/* ─────────── 提示词接口 ─────────── */

export interface PromptContext {
  goalText: string
  dailyMinutes: number
  level: string
  weakTags: string[]
  personaLevel: number
}

export interface JudgeItem {
  id: string
  type: string
  prompt: string
  answer: string
  refAnswer?: string
}

export interface SettleFacts {
  doneUnits: number
  correctRate: number
  streak: number
  debtMinutes: number
}

export interface SubjectPrompts {
  teachSystem: string
  teachUser(unit: UnitSeed, ctx: PromptContext): string
  homeworkSystem: string
  homeworkUser(units: UnitSeed[], ctx: PromptContext, count: number): string
  judgeSystem: string
  judgeUser(items: JudgeItem[], candidateTags: string[]): string
  persona(level: number): string
  settleUser(facts: SettleFacts, persona: string): string
}

export interface SubjectPack {
  id: string
  name: string
  tagline: string
  levels: LevelDef[]
  goals: GoalDef[]
  minuteOptions: number[]
  defaultMinutes: number
  /** 摸底每档出几道题（默认 4） */
  quizPerStage: number
  units: UnitSeed[]
  /** 哪些题型能本地精确判分 */
  localJudgeTypes: QuestionType[]
  prompts: SubjectPrompts
}

/* ─────────── 通用工具 ─────────── */

export function levelRank(pack: SubjectPack, id: string): number {
  return pack.levels.find((l) => l.id === id)?.rank ?? 1
}

export function unitById(pack: SubjectPack, id: string): UnitSeed | undefined {
  return pack.units.find((u) => u.id === id)
}

export function levelLabel(pack: SubjectPack, id: string): string {
  return pack.levels.find((l) => l.id === id)?.label ?? id
}

/** 科目自定义的筛选项名（kind → 中文） */
export function kindLabel(pack: SubjectPack, kind: string): string {
  if (pack.id === 'english') {
    return kind === 'grammar' ? '语法' : kind === 'scene' ? '场景' : kind
  }
  if (pack.id === 'ai-eval') {
    const m: Record<string, string> = {
      premise: '前置',
      mechanism: '机制',
      contamination: '污染',
      behavior: '行为',
      practice: '实操',
    }
    return m[kind] ?? kind
  }
  return kind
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

/**
 * 通用摸底题生成：按档位分段取样，四选一，全客观、本地可判。
 * 每科共用这段逻辑，科目只提供 units 与 levels。
 */
export function buildQuiz(pack: SubjectPack, perStage = 4): QuizQuestion[] {
  const levels = [...pack.levels].sort((a, b) => a.rank - b.rank)
  const out: QuizQuestion[] = []
  let seed = 20261204

  for (const lv of levels) {
    const pool = pack.units
      .filter((u) => u.level === lv.id)
      .flatMap((u) => u.items.map((item) => ({ unit: u, item })))
    if (pool.length === 0) continue

    const byUnit = new Map<string, typeof pool>()
    for (const p of pool) {
      const list = byUnit.get(p.unit.id) ?? []
      list.push(p)
      byUnit.set(p.unit.id, list)
    }

    const unitIds = [...byUnit.keys()]
    const picked: typeof pool = []
    for (let i = 0; i < perStage && unitIds.length > 0; i++) {
      const ui = Math.floor(mulberry32(seed + i)() * unitIds.length)
      const uid = unitIds.splice(ui, 1)[0]
      const items = byUnit.get(uid) ?? []
      if (items.length === 0) continue
      const ii = Math.floor(mulberry32(seed + i * 31)() * items.length)
      picked.push(items[ii])
    }
    seed += 977

    for (let i = 0; i < picked.length; i++) {
      const { unit, item } = picked[i]
      const rnd = mulberry32(seed + i * 17)
      const sameUnit = unit.items.filter((x) => x.answer !== item.answer).map((x) => x.answer)
      const sameLevel = pool.filter((p) => p.item.answer !== item.answer).map((p) => p.item.answer)

      const distractors: string[] = []
      const take = (src: string[]) => {
        for (const s of [...src].sort(() => rnd() - 0.5)) {
          if (distractors.length >= 3) break
          if (s === item.answer || distractors.includes(s)) continue
          distractors.push(s)
        }
      }
      take(sameUnit)
      take(sameLevel)

      const options = [item.answer, ...distractors.slice(0, 3)]
      for (let k = options.length - 1; k > 0; k--) {
        const j = Math.floor(rnd() * (k + 1))
        const tmp = options[k]
        options[k] = options[j]
        options[j] = tmp
      }

      out.push({
        id: `q-${lv.id}-${unit.id}-${i}`,
        unitId: unit.id,
        unitTitle: unit.title,
        level: lv.id,
        prompt: item.prompt,
        options,
        answerIndex: options.indexOf(item.answer),
        note: [item.note, item.wrong ? `常见错法：${item.wrong}` : ''].filter(Boolean).join(' · '),
        tags: item.tags,
      })
    }
  }
  return out
}

/** 三段自适应判档：上一段过半数才进下一段；最高档需答对 3/4 */
export function decideLevel(
  pack: SubjectPack,
  perStage: { level: string; correct: number; total: number }[],
): string {
  const levels = [...pack.levels].sort((a, b) => a.rank - b.rank)
  let result = levels[0]?.id ?? ''

  for (let i = 0; i < levels.length; i++) {
    const st = perStage.find((s) => s.level === levels[i].id)
    if (!st || st.total === 0) break

    const isLast = i === levels.length - 1
    if (isLast) {
      // 最后一段本身决定最高档：过了就封顶，没过退回上一档
      result = st.correct * 4 >= st.total * 3 ? levels[i].id : (levels[i - 1] ?? levels[i]).id
      break
    }
    if (st.correct * 2 < st.total) {
      result = levels[i].id
      break
    }
    result = levels[i + 1].id
  }
  return result
}
