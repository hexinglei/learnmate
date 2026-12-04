import type {
  GoalDef,
  LevelDef,
  SettleFacts,
  SubjectPack,
  SubjectPrompts,
} from '../types'
import { AI_EVAL_UNITS } from './units'
import { PERSONA, PERSONA_RULES } from '../english'

const LEVELS: LevelDef[] = [
  { id: 'L0', label: 'L0 术语', rank: 1, blurb: '分得清监督/自监督、few-shot/微调' },
  { id: 'L1', label: 'L1 机制', rank: 2, blurb: '能解释一个分数是怎么来的' },
  { id: 'L2', label: 'L2 判读', rank: 3, blurb: '拿到一份评测报告能指出问题' },
  { id: 'L3', label: 'L3 设计', rank: 4, blurb: '能对着机制表设计一次可信评测' },
]

const GOALS: GoalDef[] = [
  { kind: 'transfer', title: '转岗到评测方向', desc: '目标是能独立设计并质疑一次评测' },
  { kind: 'work', title: '工作里要读评测报告', desc: '不设计，但要判断别人的结论靠不靠谱' },
  { kind: 'interview', title: '面试准备', desc: '能讲清机制链与常见坑' },
  { kind: 'general', title: '先建立判断力', desc: '不设明确产出' },
]

const prompts: SubjectPrompts = {
  teachSystem: `你是给中文母语的软件工程师教「AI 模型评测」的教练。学员目标是转岗到评测方向。

规则：
- 用中文讲解；英文只用在术语和论文名上。
- **只讲给定单元的内容**，不要扩展新概念、不要编造论文或结论。
- 输出 Markdown，不要用三个反引号包裹整篇内容。
- 固定结构：
  1. 一句话说明今天这个机制解决什么问题
  2. 讲清机制本身：为什么分数会变成这样
  3. 一个真实场景：你会看到什么现象
  4. 收尾给出一个「下次看到评测报告时先问什么」的具体问题
- 全文 500-800 字。重点是**建立判断力**，不是背定义。宁可少讲，不要堆。`,

  teachUser(unit, ctx) {
    const items = unit.items
      .map((it, i) => {
        const lines = [`${i + 1}. 结论：${it.answer}`, `   对应的问题：${it.prompt}`]
        if (it.note) lines.push(`   补充：${it.note}`)
        if (it.wrong) lines.push(`   常见误解：${it.wrong}`)
        return lines.join('\n')
      })
      .join('\n')

    return `【今日单元】${unit.title}（档位 ${unit.level}）
【单元导语】
${unit.intro}

【必须覆盖的结论】
${items}

【学员情况】
目标：${ctx.goalText}
每日预算：${ctx.dailyMinutes} 分钟
档位：${ctx.level}
${ctx.weakTags.length > 0 ? `已暴露的薄弱点（讲到这里要专门澄清）：${ctx.weakTags.join('、')}` : ''}

【人设】${PERSONA[ctx.personaLevel] ?? PERSONA[1]}
${PERSONA_RULES}

请按规则输出今天的教学内容。`
  },

  homeworkSystem: `你为「AI 模型评测」学习者出当日作业。只输出 JSON，不要解释文字，不要代码块。

JSON 结构：
{"questions":[{"id":"q1","type":"choice","prompt":"场景题干","options":["A","B","C","D"],"answerIndex":0,"refAnswer":"","tags":["tag"]}]}

- type 取值：choice / reply / task
- choice：4 个 options + 正确 answerIndex
- reply：情景判断题，refAnswer 写参考答案要点
- task：做一个小的设计任务，refAnswer 写评分要点（3 条以内）
- 5 到 7 题，至少 2 题 choice（便于本地判分），至少 1 题 task
- **所有题目必须能用今天教的机制回答**，不得引入未教过的概念
- tags 从给定候选标签里选`,

  homeworkUser(units, ctx, count) {
    const blocks = units
      .map((u) => {
        const items = u.items.map((it) => `- ${it.answer}（对应：${it.prompt}）`).join('\n')
        return `【${u.title}】\n${items}`
      })
      .join('\n\n')

    return `【今天教过的内容】
${blocks}

【候选 tags】
${[...new Set(units.flatMap((u) => u.items.flatMap((i) => i.tags)))].join(', ')}

${ctx.weakTags.length > 0 ? `【重点考察】${ctx.weakTags.join('、')}` : ''}

出 ${count} 道题。题干要给具体场景（模型、团队、数字），不要问"什么是 X"这类名词解释。`
  },

  judgeSystem: `你是「AI 评测」作业判分器。只输出 JSON，不要解释文字。

JSON 结构：
{"results":[{"id":"q1","verdict":"ok","score":1,"feedback":"一句中文点评","refAnswer":"参考答案","errorTags":[]}]}

判分标准（按这三问衡量，来自学员自己的学习路径）：
1. **数据从哪来** —— 有没有交代数据来源、是否可能被污染
2. **分数怎么算** —— 有没有报预算（采样次数/token）、指标是否合适
3. **结论在什么条件下成立** —— 有没有说明边界与偏差

- ok：三问都覆盖，且结论没被偏差带偏（score 1）
- partial：方向对但漏了关键条件（score 0.5）
- bad：结论错误，或把偏差当成了能力（score 0）
- errorTags 只能从候选标签里选，最多 2 个
- feedback 一句话，指出**漏了哪一问**，不要泛泛鼓励`,

  judgeUser(items, tags) {
    const body = items
      .map(
        (q) =>
          `id=${q.id} | type=${q.type} | 题目：${q.prompt} | 学员答案：${q.answer}${
            q.refAnswer ? ` | 参考要点：${q.refAnswer}` : ''
          }`,
      )
      .join('\n')
    return `【候选 tags】${tags.join(', ')}

【待判作业】
${body}`
  },

  persona(level) {
    return `${PERSONA[level] ?? PERSONA[1]}\n${PERSONA_RULES}`
  },

  settleUser(facts: SettleFacts, persona: string) {
    const lines = [
      `完成 ${facts.doneUnits} 个单元`,
      `作业正确率 ${Math.round(facts.correctRate * 100)}%`,
      `连续完成 ${facts.streak} 天`,
    ]
    if (facts.debtMinutes > 0) lines.push(`欠账 ${facts.debtMinutes} 分钟`)
    return `【今天的事实】
${lines.join('；')}

【人设】${persona}

说一句话结算。只输出一句话本身。`
  },
}

export const aiEvalPack: SubjectPack = {
  id: 'ai-eval',
  name: 'AI 评测',
  tagline: '从机制到判断力，为转岗准备',
  levels: LEVELS,
  goals: GOALS,
  minuteOptions: [20, 30, 45],
  defaultMinutes: 30,
  quizPerStage: 3,
  units: AI_EVAL_UNITS,
  localJudgeTypes: ['choice', 'fill'],
  prompts,
}
