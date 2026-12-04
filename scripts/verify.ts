/**
 * 纯逻辑回归验证（不需要浏览器）。
 * 由 scripts/verify.mjs 打包后交给 node 执行；断言失败即非零退出。
 */
import { SUBJECTS, englishPack, aiEvalPack, buildQuiz, decideLevel } from '../src/subjects'
import { levelRank } from '../src/subjects/types'
import { buildQueue, homeworkMinutes, pickBatch } from '../src/lib/plan'
import { cardsForUnit, applyGrade } from '../src/lib/srs'
import { computeStreak } from '../src/lib/daily'
import type { StudyLog } from '../src/lib/db'

let fail = 0
function check(name: string, cond: boolean, extra?: unknown): void {
  if (cond) {
    console.log(`  ok   ${name}`)
  } else {
    fail++
    console.log(`  FAIL ${name}${extra === undefined ? '' : ' :: ' + JSON.stringify(extra)}`)
  }
}

console.log('== 科目注册 ==')
check('至少两个科目', SUBJECTS.length >= 2, SUBJECTS.length)

for (const pack of SUBJECTS) {
  console.log(`-- ${pack.name} --`)
  check(`${pack.name} 单元数 >= 12`, pack.units.length >= 12, pack.units.length)
  check(
    `${pack.name} 单元 id 唯一`,
    new Set(pack.units.map((u) => u.id)).size === pack.units.length,
  )

  const levelIds = new Set(pack.levels.map((l) => l.id))
  check(
    `${pack.name} 单元的 level 都在 levels 里`,
    pack.units.every((u) => levelIds.has(u.level)),
    pack.units.filter((u) => !levelIds.has(u.level)).map((u) => `${u.id}:${u.level}`),
  )
  const unitIds = new Set(pack.units.map((u) => u.id))
  check(
    `${pack.name} dependsOn 都指向存在的单元`,
    pack.units.every((u) => u.dependsOn.every((d) => unitIds.has(d))),
    pack.units.filter((u) => u.dependsOn.some((d) => !unitIds.has(d))).map((u) => u.id),
  )
  check(
    `${pack.name} 每单元 >= 2 条内容`,
    pack.units.every((u) => u.items.length >= 2),
    pack.units.filter((u) => u.items.length < 2).map((u) => u.id),
  )
  check(
    `${pack.name} 每条内容都有 prompt/answer/tags`,
    pack.units.every((u) =>
      u.items.every((i) => i.prompt.trim() !== '' && i.answer.trim() !== '' && i.tags.length > 0),
    ),
  )
  check(
    `${pack.name} 每个单元都有 source`,
    pack.units.every((u) => Boolean(u.source?.label)),
  )
  check(
    `${pack.name} 档位 rank 唯一`,
    new Set(pack.levels.map((l) => l.rank)).size === pack.levels.length,
  )
  check(`${pack.name} 有提示词`, Boolean(pack.prompts.teachSystem && pack.prompts.judgeSystem))
}

console.log('== 队列（排课核心）==')
function depViolation(unitIds: string[], pack = englishPack): { bad: string; dep: string } | null {
  const pos = new Map(unitIds.map((id, i) => [id, i]))
  for (const id of unitIds) {
    const u = pack.units.find((x) => x.id === id)
    if (!u) continue
    for (const d of u.dependsOn) {
      if (!pos.has(d)) continue
      if ((pos.get(d) as number) > (pos.get(id) as number)) return { bad: id, dep: d }
    }
  }
  return null
}

for (const pack of SUBJECTS) {
  const lowest = [...pack.levels].sort((a, b) => a.rank - b.rank)[0].id
  const q = buildQueue(pack, lowest, new Set())
  check(`${pack.name} 空进度时队列非空`, q.units.length > 0, q.units.length)
  check(
    `${pack.name} 队列档位不超上限（含放宽一档）`,
    q.units.every((u) => levelRank(pack, u.level) <= levelRank(pack, lowest) + 1),
    q.units.map((u) => `${u.id}:${u.level}`),
  )
  check(`${pack.name} 队列依赖顺序正确`, depViolation(q.units.map((u) => u.id), pack) === null)

  const allDone = new Set(pack.units.map((u) => u.id))
  const empty = buildQueue(pack, lowest, allDone)
  check(`${pack.name} 全部学完后队列为空`, empty.units.length === 0, empty.units.length)
}

const aiLowest = [...aiEvalPack.levels].sort((a, b) => a.rank - b.rank)[0].id
const aiQueue = buildQueue(aiEvalPack, aiLowest, new Set(), 99)
check(
  'AI 评测：同档不足 minUnits 时放宽一档',
  aiQueue.units.some((u) => levelRank(aiEvalPack, u.level) > levelRank(aiEvalPack, aiLowest)),
  aiQueue.capLevel,
)

console.log('== 取一批 ==')
for (const pack of SUBJECTS) {
  const lowest = [...pack.levels].sort((a, b) => a.rank - b.rank)[0].id
  const q = buildQueue(pack, lowest, new Set())
  for (const daily of [20, 30, 45]) {
    const batch = pickBatch(q.units, daily)
    const budget = Math.max(8, daily - 5 - homeworkMinutes(daily))
    const used = batch.units.reduce((s, u) => s + u.estMinutes, 0)
    check(`${pack.name}/${daily}min 至少取 1 个`, batch.units.length >= 1, batch.units.length)
    check(
      `${pack.name}/${daily}min 不超教学预算（单单元不可拆除外）`,
      used <= budget || batch.units.length === 1,
      { used, budget },
    )
    check(
      `${pack.name}/${daily}min 记账分钟数合理`,
      batch.minutes === 5 + homeworkMinutes(daily) + used,
      batch.minutes,
    )
  }
}

console.log('== 摸底题库 ==')
for (const pack of SUBJECTS) {
  const qs = buildQuiz(pack, pack.quizPerStage)
  check(`${pack.name} 题数 > 0`, qs.length > 0, qs.length)
  check(
    `${pack.name} 每题 4 个选项`,
    qs.every((q) => q.options.length === 4),
    qs.filter((q) => q.options.length !== 4).map((q) => q.id),
  )
  check(
    `${pack.name} 选项不重复`,
    qs.every((q) => new Set(q.options).size === q.options.length),
    qs.filter((q) => new Set(q.options).size !== q.options.length).map((q) => q.id),
  )
  check(
    `${pack.name} answerIndex 合法`,
    qs.every((q) => q.answerIndex >= 0 && q.answerIndex < q.options.length),
  )
  const again = buildQuiz(pack, pack.quizPerStage)
  check(
    `${pack.name} 题库确定性`,
    JSON.stringify(qs.map((q) => q.id + q.answerIndex)) ===
      JSON.stringify(again.map((q) => q.id + q.answerIndex)),
  )
  check(
    `${pack.name} 覆盖所有档位`,
    new Set(qs.map((q) => q.level)).size === pack.levels.length,
    [...new Set(qs.map((q) => q.level))],
  )
}

console.log('== 判档 ==')
check('A2 段低分 -> A2', decideLevel(englishPack, [{ level: 'A2', correct: 1, total: 4 }]) === 'A2')
check(
  'A2 过 / B1 低分 -> B1',
  decideLevel(englishPack, [
    { level: 'A2', correct: 3, total: 4 },
    { level: 'B1', correct: 1, total: 4 },
  ]) === 'B1',
)
check(
  '三段都高 -> B2',
  decideLevel(englishPack, [
    { level: 'A2', correct: 4, total: 4 },
    { level: 'B1', correct: 3, total: 4 },
    { level: 'B2', correct: 3, total: 4 },
  ]) === 'B2',
)
check(
  'B2 段 2/4 -> 仍 B1',
  decideLevel(englishPack, [
    { level: 'A2', correct: 4, total: 4 },
    { level: 'B1', correct: 4, total: 4 },
    { level: 'B2', correct: 2, total: 4 },
  ]) === 'B1',
)

console.log('== SRS 调度 ==')
const unit0 = englishPack.units[0]
const fresh = cardsForUnit('t-test', unit0, 0)
check('每个内容项生成一张卡', fresh.length === unit0.items.length, fresh.length)
check('卡片带 trackId', fresh.every((c) => c.trackId === 't-test'))
check('新卡立即可复习', fresh.every((c) => c.due === 0))

const t0 = 1_700_000_000_000
const base = { ...fresh[0], due: t0, interval: 0, ease: 2.5, reps: 0, lapses: 0 }
const g1 = applyGrade(base, 'good', t0)
check('good 首次 -> 1 天', g1.interval === 1 && g1.reps === 1, g1.interval)
const g2 = applyGrade(g1, 'good', t0)
check('good 第二次按 ease 放大', g2.interval === Math.round(1 * 2.5), g2.interval)
const e1 = applyGrade(base, 'easy', t0)
check('easy 提高 ease', e1.ease > base.ease, e1.ease)
const a1 = applyGrade(base, 'again', t0)
check('again 重置 reps', a1.reps === 0)
check('again 十分钟后再来', a1.due === t0 + 600_000)
let down = base
for (let i = 0; i < 12; i++) down = applyGrade(down, 'again', t0)
check('ease 有下限 1.3', down.ease >= 1.3, down.ease)

console.log('== 连续天数 ==')
function mkLog(date: string): StudyLog {
  return {
    id: `l-${date}`,
    trackId: 't-test',
    date,
    unitIds: [],
    minutes: 20,
    correctRate: 1,
    settled: true,
    createdAt: 0,
  }
}
check(
  '连续三天（含今天）',
  computeStreak([mkLog('2026-12-04'), mkLog('2026-12-03'), mkLog('2026-12-02')], '2026-12-04') === 3,
)
check(
  '今天未完成时不清零（从昨天数）',
  computeStreak([mkLog('2026-12-03'), mkLog('2026-12-02')], '2026-12-04') === 2,
)
check(
  '断档后只算最近一段',
  computeStreak([mkLog('2026-12-03'), mkLog('2026-12-01')], '2026-12-04') === 1,
)
check('没有任何记录 -> 0', computeStreak([], '2026-12-04') === 0)

console.log(fail === 0 ? '\n全部通过' : `\n失败 ${fail} 项`)
if (fail > 0) throw new Error(`assertions failed: ${fail}`)
