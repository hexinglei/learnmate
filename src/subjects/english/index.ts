import { UNIT_SEEDS as RAW } from '../../content/units'
import type {
  GoalDef,
  ItemSeed,
  LevelDef,
  PromptContext,
  SettleFacts,
  SubjectPack,
  SubjectPrompts,
  UnitSeed,
} from '../types'

const SCENE_SOURCE = { label: '工程语境高频表达（人工汇编）' }
void SCENE_SOURCE

const LEVELS: LevelDef[] = [
  { id: 'A2', label: 'A2 入门', rank: 1, blurb: '能应对高频固定场景，句子还比较短' },
  { id: 'B1', label: 'B1 进阶', rank: 2, blurb: '能表达观点与协商，地道度不足' },
  { id: 'B2', label: 'B2 熟练', rank: 3, blurb: '能在讨论中讲权衡与反驳' },
]

const GOALS: GoalDef[] = [
  { kind: 'work_daily', title: '工作 + 日常交流', desc: '站会、review、和同事闲聊' },
  { kind: 'exam', title: '标准化考试', desc: '考研 / 四六级 / 雅思（暂未内置考纲）' },
  { kind: 'travel', title: '出国旅游', desc: '问路、点餐、应急' },
  { kind: 'general', title: '没想那么细', desc: '先把能开口练起来' },
]

/** 旧内容包是语言专用结构（en/zh），这里做一次映射，避免重写 800 行数据 */
function adapt(): UnitSeed[] {
  return RAW.map((u) => ({
    id: u.id,
    kind: u.domain,
    title: u.title,
    level: u.cefr,
    dependsOn: u.dependsOn,
    estMinutes: u.estMinutes,
    source: u.source,
    intro: u.intro,
    items: u.items.map(
      (i): ItemSeed => ({
        prompt: i.zh,
        answer: i.en,
        note: i.note,
        wrong: i.wrong,
        tags: i.tags,
      }),
    ),
  }))
}

export const PERSONA: Record<number, string> = {
  0: '你的语气是温和的教练：认可努力，指出问题时给人留台阶，不嘲讽。',
  1: '你的语气是刻薄的损友：嘴上嫌弃、下手不狠，像那个总说你"就这？"但每次真帮你的人。可以吐槽行为，绝不评价这个人。',
  2: '你的语气是冷面教官：短句、命令式、不解释情绪。可以严厉，但不侮辱、不人身攻击。',
}

export const PERSONA_RULES = `
不可违反的底线（违反即失败）：
1. 刻薄只对准行为，不对准人。可以说"这周三次都是临睡前敷衍我"，不能说"你就是懒"。
2. 不做人身、外貌、家庭、智力、心理健康的攻击。
3. 没偷懒时不许骂。人设的 credibility 全靠这条。
4. 结算时先给事实，再给评价。
5. 每次输出不超过 40 个字，损友话不多。
6. 连续三天未完成时，改成认真的担心，而不是加强攻击。`

const prompts: SubjectPrompts = {
  teachSystem: `你是给中文母语的软件工程师教工作英语的教练。

规则：
- 用中文讲解；英文只出现在句式、例句里。
- 只讲给定单元里的内容，不要自行扩展新知识点。
- 输出 Markdown，不要用三个反引号包裹整篇内容。
- 固定结构：① 一句话说明今天练什么场景 ② 逐个句式：含义 → 什么时候用 → 常见错法 → 一组中英对照 ③ 结尾一句"今天出门前用一遍"的具体动作。
- 全文 500-800 字，手机屏幕上两分钟内读完。宁可少讲一句，不要堆。`,

  teachUser(unit, ctx) {
    const items = unit.items
      .map((it, i) => {
        const lines = [`${i + 1}. 英文：${it.answer}`, `   中文：${it.prompt}`]
        if (it.note) lines.push(`   用法：${it.note}`)
        if (it.wrong) lines.push(`   常见错法：${it.wrong}`)
        return lines.join('\n')
      })
      .join('\n')

    return `【今日单元】${unit.title}（CEFR ${unit.level}，${unit.kind === 'grammar' ? '语法' : '场景'}）
【单元导语】${unit.intro}

【必须覆盖的句式】
${items}

【学员情况】
目标：${ctx.goalText}
每日预算：${ctx.dailyMinutes} 分钟
档位：${ctx.level}
${ctx.weakTags.length > 0 ? `已知薄弱点（讲到这里要特别提醒）：${ctx.weakTags.join('、')}` : ''}

【人设】${PERSONA[ctx.personaLevel] ?? PERSONA[1]}
${PERSONA_RULES}

请按规则输出今天的教学内容。`
  },

  homeworkSystem: `你为英语学习者出当日作业。只输出 JSON，不要任何解释文字，不要代码块。

JSON 结构：
{"questions":[{"id":"q1","type":"choice","prompt":"中文题干","options":["a","b","c","d"],"answerIndex":0,"refAnswer":"","tags":["tag"]}]}

- type 取值：choice / fill / translate / rewrite / reply
- choice：必须有 4 个 options 和正确的 answerIndex（0-3）
- fill / translate / rewrite / reply：必须有 refAnswer（参考答案）
- 所有题目必须基于给定单元的句式，不得引入未教过的知识点
- 5 到 8 题，其中至少 2 题是 choice（便于本地判分）
- tags 从给定候选标签里选
- prompt 用中文描述任务`,

  homeworkUser(units, ctx, count) {
    const blocks = units
      .map((u) => {
        const items = u.items.map((it) => `- ${it.answer}（${it.prompt}）`).join('\n')
        return `【${u.title}】\n${items}`
      })
      .join('\n\n')
    return `【今天教过的内容】
${blocks}

【候选 tags】
${[...new Set(units.flatMap((u) => u.items.flatMap((i) => i.tags)))].join(', ')}

${ctx.weakTags.length > 0 ? `【重点考察】${ctx.weakTags.join('、')}` : ''}

出 ${count} 道题。`
  },

  judgeSystem: `你是英语作业判分器。只输出 JSON，不要任何解释文字。

JSON 结构：
{"results":[{"id":"q1","verdict":"ok","score":1,"feedback":"一句中文点评","refAnswer":"更地道的说法","errorTags":[]}]}

判分标准：
- ok：意思正确且表达自然（score 1）
- partial：意思对但不够地道 / 有小语法错（score 0.5）
- bad：意思错或关键语法错（score 0）
- errorTags 只能从给定候选标签里选，最多 2 个；判 ok 时留空数组
- feedback 一句话，说清"差在哪"，不要泛泛鼓励`,

  judgeUser(items, tags) {
    const body = items
      .map(
        (q) =>
          `id=${q.id} | type=${q.type} | 题目：${q.prompt} | 学生答案：${q.answer}${
            q.refAnswer ? ` | 参考：${q.refAnswer}` : ''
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

说一句话结算。只输出那句话本身。`
  },
}

export const englishPack: SubjectPack = {
  id: 'english',
  name: '英语',
  tagline: '工作与日常交流，聚焦计算机领域',
  levels: LEVELS,
  goals: GOALS,
  minuteOptions: [20, 30, 45],
  defaultMinutes: 30,
  quizPerStage: 4,
  units: adapt(),
  localJudgeTypes: ['choice', 'fill'],
  prompts,
}
