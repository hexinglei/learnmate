/**
 * 纯逻辑回归验证（不需要浏览器）。
 * 由 scripts/verify.mjs 打包后交给 node 执行；断言失败即非零退出。
 *
 * 覆盖：内容包完整性、排课不变量、题库结构、判档规则。
 * 后面每加一个里程碑，都应该往这里补断言。
 */
import { buildWeek } from '../src/lib/plan'
import { buildAssessment, decideLevel } from '../src/lib/assess'
import { applyGrade, cardsForUnit } from '../src/lib/srs'
import { UNIT_BY_ID, UNIT_SEEDS, cefrRank } from '../src/content/units'

let fail = 0
function check(name: string, cond: boolean, extra?: unknown): void {
  if (cond) {
    console.log(`  ok   ${name}`)
  } else {
    fail++
    console.log(`  FAIL ${name}${extra === undefined ? '' : ' :: ' + JSON.stringify(extra)}`)
  }
}

console.log('== 内容包 ==')
const items = UNIT_SEEDS.reduce((s, u) => s + u.items.length, 0)
check('单元数 >= 15', UNIT_SEEDS.length >= 15, UNIT_SEEDS.length)
check('id 唯一', new Set(UNIT_SEEDS.map((u) => u.id)).size === UNIT_SEEDS.length)
check(
  'dependsOn 指向存在的单元',
  UNIT_SEEDS.every((u) => u.dependsOn.every((d) => UNIT_BY_ID.has(d))),
  UNIT_SEEDS.filter((u) => u.dependsOn.some((d) => !UNIT_BY_ID.has(d))).map((u) => u.id),
)
check('每单元 >= 3 条句式', UNIT_SEEDS.every((u) => u.items.length >= 3))
check('句式总数 >= 50', items >= 50, items)
check(
  '每条句式都有 tags（错题画像依赖它）',
  UNIT_SEEDS.every((u) => u.items.every((i) => i.tags.length > 0)),
)
check(
  '所有单元都有 source',
  UNIT_SEEDS.every((u) => Boolean(u.source?.label)),
)

function depOrderViolation(unitIds: string[]): { bad: string; dep: string } | null {
  const pos = new Map(unitIds.map((id, i) => [id, i]))
  for (const id of unitIds) {
    const u = UNIT_BY_ID.get(id)
    if (!u) continue
    for (const d of u.dependsOn) {
      if (!pos.has(d)) continue
      if ((pos.get(d) as number) > (pos.get(id) as number)) return { bad: id, dep: d }
    }
  }
  return null
}

console.log('== 排课不变量 ==')
const cases: [string, number][] = [
  ['A2', 20],
  ['A2', 30],
  ['B1', 30],
  ['B1', 45],
  ['B2', 45],
]
const counts: Record<string, number> = {}

for (const [level, minutes] of cases) {
  const w = buildWeek({ level, dailyMinutes: minutes, startDate: new Date(2026, 10, 28) })
  const tag = `${level}/${minutes}min`
  counts[tag] = w.unitIds.length

  check(`${tag} 恰好 7 天`, w.days.length === 7, w.days.length)
  check(`${tag} 单元无重复`, new Set(w.unitIds).size === w.unitIds.length)
  check(
    `${tag} 不超过 capLevel`,
    w.unitIds.every((id) => cefrRank(UNIT_BY_ID.get(id)!.cefr) <= cefrRank(w.capLevel)),
    w.capLevel,
  )
  check(`${tag} 依赖顺序正确`, depOrderViolation(w.unitIds) === null, depOrderViolation(w.unitIds))
  check(
    `${tag} 超预算只能因单单元不可拆`,
    w.days.every((d) => d.minutes <= minutes || (d.overBudget && d.unitIds.length === 1)),
    w.days.map((d) => `${d.minutes}${d.overBudget ? '!' : ''}`),
  )
  check(`${tag} 每天都有安排`, w.days.every((d) => d.unitIds.length > 0))
  check(`${tag} 至少排入 1 个`, w.unitIds.length >= 1, w.unitIds.length)
  check(`${tag} rationale 非空`, w.rationale.length > 20)
  console.log(
    `       -> ${w.unitIds.length} 单元 / 顺延 ${w.leftover} / 每日 ${w.days
      .map((d) => d.minutes)
      .join(',')}`,
  )
}

check(
  '预算越大排得越多',
  counts['B1/45min'] >= counts['B1/30min'] && counts['B2/45min'] >= counts['A2/20min'],
  counts,
)
check(
  '同档内容不足时顺延一档',
  buildWeek({ level: 'A2', dailyMinutes: 30 }).capLevel !== 'A2',
  buildWeek({ level: 'A2', dailyMinutes: 30 }).capLevel,
)

console.log('== 摸底题库 ==')
const qs = buildAssessment(4)
check('题数 4~12', qs.length >= 4 && qs.length <= 12, qs.length)
check(
  '每题 4 选项',
  qs.every((q) => q.options.length === 4),
  qs.filter((q) => q.options.length !== 4).map((q) => q.id),
)
check(
  '选项互不重复',
  qs.every((q) => new Set(q.options).size === q.options.length),
  qs.filter((q) => new Set(q.options).size !== q.options.length).map((q) => q.id),
)
check(
  'answerIndex 合法',
  qs.every((q) => q.answerIndex >= 0 && q.answerIndex < q.options.length),
)
check(
  '每题都有 tags',
  qs.every((q) => q.tags.length > 0),
)
const again = buildAssessment(4)
check(
  '题库确定性',
  JSON.stringify(qs.map((q) => q.id + q.answerIndex)) ===
    JSON.stringify(again.map((q) => q.id + q.answerIndex)),
)
check('覆盖三档', [...new Set(qs.map((q) => q.cefr))].sort().join(',') === 'A2,B1,B2')

console.log('== 判档规则 ==')
check('A2 低分 -> A2', decideLevel([{ cefr: 'A2', correct: 1, total: 4 }]) === 'A2')
check(
  'A2 过 / B1 低分 -> B1',
  decideLevel([
    { cefr: 'A2', correct: 3, total: 4 },
    { cefr: 'B1', correct: 1, total: 4 },
  ]) === 'B1',
)
check(
  '三段都高 -> B2',
  decideLevel([
    { cefr: 'A2', correct: 4, total: 4 },
    { cefr: 'B1', correct: 3, total: 4 },
    { cefr: 'B2', correct: 3, total: 4 },
  ]) === 'B2',
)
check(
  'B2 段 2/4 -> 仍 B1',
  decideLevel([
    { cefr: 'A2', correct: 4, total: 4 },
    { cefr: 'B1', correct: 4, total: 4 },
    { cefr: 'B2', correct: 2, total: 4 },
  ]) === 'B1',
)

console.log('== SRS 调度 ==')
const unit0 = UNIT_SEEDS[0]
const fresh = cardsForUnit(unit0, 0)
check('每个句式生成一张卡', fresh.length === unit0.items.length, fresh.length)
check(
  '卡片 id 稳定且带单元前缀',
  fresh.every((c) => c.id.startsWith(`c-${unit0.id}-`)),
)
check('新卡立即可复习', fresh.every((c) => c.due === 0))

const t0 = 1_700_000_000_000
const base = { ...fresh[0], due: t0, interval: 0, ease: 2.5, reps: 0, lapses: 0 }

const g1 = applyGrade(base, 'good', t0)
check('good 首次 -> 1 天', g1.interval === 1 && g1.reps === 1, g1.interval)
check('good 首次 due 正确', g1.due === t0 + 86_400_000)

const g2 = applyGrade(g1, 'good', t0)
check('good 第二次按 ease 放大', g2.interval === Math.round(1 * 2.5), g2.interval)

const e1 = applyGrade(base, 'easy', t0)
check('easy 提高 ease', e1.ease > base.ease, e1.ease)
check('easy 间隔不小于 good', e1.interval >= g1.interval, [e1.interval, g1.interval])

const a1 = applyGrade(base, 'again', t0)
check('again 重置 reps', a1.reps === 0)
check('again 累计 lapses', a1.lapses === 1)
check('again 十分钟后再来', a1.due === t0 + 600_000)
check('again 降低 ease', a1.ease < base.ease)

let down = base
for (let i = 0; i < 12; i++) down = applyGrade(down, 'again', t0)
check('ease 有下限 1.3', down.ease >= 1.3, down.ease)

let up = base
for (let i = 0; i < 12; i++) up = applyGrade(up, 'easy', t0)
check('ease 有上限 3.0', up.ease <= 3.0, up.ease)

console.log(fail === 0 ? '\n全部通过' : `\n失败 ${fail} 项`)
if (fail > 0) throw new Error(`assertions failed: ${fail}`)
