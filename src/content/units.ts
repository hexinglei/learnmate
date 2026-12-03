/**
 * 内容包 v1：职场 / 计算机语境 + CEFR 语法点。
 *
 * 关于出处：v1 每条给出的是「语境出处类型」，**不给具体 URL**。
 * 原因是我不愿意编造我没核实过的链接——那比没有出处更糟。
 * 这一层来源在 v2 会由真实语料管道（GitHub PR review / Stack Overflow / MDN）
 * 替换成带具体出处的句式，并可统计覆盖率。见 PLAN.md §6.1 第三级。
 */

export type Cefr = 'A2' | 'B1' | 'B2'

export const CEFR_RANK: Record<string, number> = {
  A2: 1,
  B1: 2,
  B2: 3,
}

export function cefrRank(c: string): number {
  return CEFR_RANK[c] ?? 1
}

export interface Source {
  label: string
  url?: string
}

export interface PhraseItem {
  /** 目标英文句式 */
  en: string
  /** 中文意思 / 使用场景 */
  zh: string
  /** 什么时候用 */
  note?: string
  /** 常见错法 */
  wrong?: string
  /** 错题标签，喂给错题画像 */
  tags: string[]
}

export interface UnitSeed {
  id: string
  domain: 'scene' | 'grammar'
  title: string
  cefr: Cefr
  dependsOn: string[]
  estMinutes: number
  source: Source
  /** 教学导语（markdown） */
  intro: string
  items: PhraseItem[]
}

const SCENE_SOURCE: Source = { label: '工程语境高频表达（人工汇编）' }
const GRAMMAR_SOURCE: Source = { label: 'CEFR 语法点（对齐 English Grammar Profile 分级）' }

export const UNIT_SEEDS: UnitSeed[] = [
  /* ─────────── A2 ─────────── */
  {
    id: 'g-present-perfect',
    domain: 'grammar',
    title: '现在完成时 vs 一般过去时：汇报进展时到底用哪个',
    cefr: 'A2',
    dependsOn: [],
    estMinutes: 12,
    source: GRAMMAR_SOURCE,
    intro: `汇报进度时的核心区别：

- **现在完成时**（have done）= 结果和**现在**有关，不关心哪天做的
- **一般过去时**（did）= 交代**过去某个时间点**发生了什么

站会上说「我完成了」用现在完成，因为重点是"现在它已经好了"。一旦你说了 yesterday / last week 这种明确时间，就必须切回一般过去时。`,
    items: [
      {
        en: "I've finished the API integration.",
        zh: '我完成了 API 集成。',
        note: '强调结果：现在它是好的。站会最常用。',
        wrong: "I finished the API integration.（没说时间点，听起来像在交代旧事）",
        tags: ['tense:present_perfect', 'tense:past_simple'],
      },
      {
        en: 'I finished it yesterday, and today I am picking up the retry logic.',
        zh: '我昨天做完了，今天在接重试逻辑。',
        note: '有明确时间点 yesterday，用一般过去时；今天在做的事用现在进行时。',
        wrong: "I have finished it yesterday.（have done 不能接明确过去时间）",
        tags: ['tense:present_perfect', 'tense:past_simple'],
      },
      {
        en: "I've been working on the login flow for two days.",
        zh: '登录流程我已经做了两天了。',
        note: '现在完成进行时：动作从过去持续到现在，还在继续。',
        wrong: 'I am working on the login flow for two days.',
        tags: ['tense:present_perfect_continuous'],
      },
      {
        en: "It hasn't been deployed yet.",
        zh: '它还没部署。',
        note: '尚未完成的常见说法，比 "It is not deployed" 更自然。',
        tags: ['tense:present_perfect', 'voice:passive'],
      },
    ],
  },
  {
    id: 's-standup',
    domain: 'scene',
    title: '站会汇报：昨天做了什么、今天做什么、有没有阻塞',
    cefr: 'A2',
    dependsOn: ['g-present-perfect'],
    estMinutes: 14,
    source: SCENE_SOURCE,
    intro: `站会的三段式，几乎是固定模板：

1. **Yesterday**：\`I finished…\` / \`I've been working on…\`
2. **Today**：\`Today I'm picking up…\` / \`I'll move on to…\`
3. **Blockers**：\`I'm blocked on…\` / \`No blockers on my side.\`

最后一句 "No blockers" 是高频固定说法，别说成 "I have no blocking"。`,
    items: [
      {
        en: "Yesterday I finished the API integration, and today I'm picking up the retry logic.",
        zh: '昨天我完成了 API 集成，今天在接重试逻辑。',
        note: '"pick up" = 接着做，比自己说 "start doing" 自然得多。',
        tags: ['scene:standup', 'collocation:pick_up'],
      },
      {
        en: "I'm blocked on the staging credentials, so I've moved on to something else.",
        zh: '我卡在预发环境的凭据上，所以先去做别的了。',
        note: '"be blocked on X" 是最标准的阻塞表达。',
        wrong: 'I am blocked by the staging credentials.（意思偏了，是"被它堵住"而非"卡在这事上"）',
        tags: ['scene:standup', 'collocation:blocked_on'],
      },
      {
        en: 'No blockers on my side.',
        zh: '我这边没有阻塞。',
        note: '固定说法，四个词解决一句。',
        wrong: 'I have no blocking.',
        tags: ['scene:standup'],
      },
      {
        en: "It should be done by tomorrow, assuming nothing else comes up.",
        zh: '应该明天能完成，前提是没有别的事插进来。',
        note: '"assuming…" 给承诺加条件，是职场里非常实用的缓冲。',
        tags: ['scene:standup', 'hedging:assuming'],
      },
    ],
  },
  {
    id: 's-ask-help',
    domain: 'scene',
    title: '卡住了怎么开口求助（不显得无能）',
    cefr: 'A2',
    dependsOn: [],
    estMinutes: 13,
    source: SCENE_SOURCE,
    intro: `求助的关键不是措辞客气，而是**先说你已经试过什么**，这样对方知道你不是伸手党。

- 先给现状：\`I'm stuck on…\` / \`I've been going in circles on…\`
- 再给请求：\`Could you give me a hand?\` / \`Can we pair on it?\`
- 最后给余地：\`when you have a minute\` / \`no rush\``,
    items: [
      {
        en: "I'm stuck on the migration script. Could you give me a hand when you have a minute?",
        zh: '我卡在迁移脚本上了。你有空能帮我看看吗？',
        note: '"give someone a hand" = 搭把手，比 help 更口语。',
        tags: ['scene:ask_help', 'collocation:give_a_hand'],
      },
      {
        en: "I've been going in circles on this. Can we pair on it for twenty minutes?",
        zh: '我在这上面绕来绕去。能不能结对看一下，二十分钟？',
        note: '"go in circles" = 原地打转，非常地道。',
        tags: ['scene:ask_help', 'idiom:go_in_circles'],
      },
      {
        en: "Would you mind taking a look? I might be missing something obvious.",
        zh: '你能帮忙看一眼吗？我可能漏了什么很明显的东西。',
        note: '主动示弱一句，对方更容易答应。',
        tags: ['scene:ask_help', 'politeness:would_you_mind'],
      },
      {
        en: "I can't reproduce it locally, so I'm not sure if it's environment-specific.",
        zh: '我本地复现不了，不确定是不是环境相关。',
        note: '"reproduce" 是 bug 讨论里的核心动词，别说成 "copy"。',
        tags: ['scene:ask_help', 'collocation:reproduce'],
      },
    ],
  },
  {
    id: 's-clarify',
    domain: 'scene',
    title: '没听懂：请对方重复、确认、澄清',
    cefr: 'A2',
    dependsOn: [],
    estMinutes: 13,
    source: SCENE_SOURCE,
    intro: `这是最该练熟的一组——**听不懂时装懂，代价远大于问一句**。

三板斧：
1. 没听清：\`Sorry, could you say that again?\`
2. 确认理解：\`Just to make sure I've got it — you want me to…\`
3. 要求展开：\`Could you elaborate on…?\`

注意第 2 句的 **复述**（paraphrase back）技巧：把你理解的版本说出来让对方确认，比单纯问"什么意思"高效十倍。`,
    items: [
      {
        en: 'Sorry, could you say that again? The connection cut out.',
        zh: '抱歉，能再说一遍吗？刚才断掉了。',
        note: '给一个技术理由，比空问一句更自然。',
        tags: ['scene:clarify'],
      },
      {
        en: "Just to make sure I've got it — you want me to handle the migration, not the deployment, right?",
        zh: '我确认一下理解对不对——你要我处理迁移，不是部署，对吧？',
        note: '复述 + 反问，这是最有效的一句。',
        tags: ['scene:clarify', 'function:paraphrase_back'],
      },
      {
        en: "Could you elaborate on the second part? I'm not sure I follow.",
        zh: '第二部分能展开讲讲吗？我没太跟上。',
        note: '"I\'m not sure I follow" 比 "I don\'t understand" 委婉得多。',
        tags: ['scene:clarify', 'politeness:softener'],
      },
      {
        en: 'Are you saying we should drop it, or just postpone it?',
        zh: '你的意思是不做了，还是只是往后推？',
        note: '把两个可能并列出来，让对方二选一，比开放提问快。',
        tags: ['scene:clarify', 'function:disambiguate'],
      },
    ],
  },
  {
    id: 'g-modals',
    domain: 'grammar',
    title: '情态动词的礼貌梯度：can / could / would 差在哪',
    cefr: 'A2',
    dependsOn: [],
    estMinutes: 12,
    source: GRAMMAR_SOURCE,
    intro: `同一件事，礼貌度差三档：

- \`Can you…?\` —— 中性偏直接，熟同事之间没问题
- \`Could you…?\` —— 标准礼貌，最安全
- \`Would you mind…?\` —— 最客气，后面跟 **动名词**（-ing）

最容易错的是最后一句：**Would you mind** 后面必须接 -ing，因为它字面意思是"你介意……吗"。`,
    items: [
      {
        en: 'Could you take a look at this when you get a chance?',
        zh: '你有空能看一下这个吗？',
        note: 'Could 是最安全的默认档。',
        tags: ['politeness:could'],
      },
      {
        en: 'Would you mind reviewing the PR before tomorrow?',
        zh: '你介意明天前帮我过一下这个 PR 吗？',
        note: 'Would you mind + -ing。',
        wrong: 'Would you mind to review the PR?',
        tags: ['politeness:would_you_mind', 'grammar:gerund'],
      },
      {
        en: 'Can I borrow you for five minutes?',
        zh: '能占用你五分钟吗？',
        note: '"borrow you" 是很地道的口语说法。',
        tags: ['politeness:can', 'idiom:borrow_someone'],
      },
    ],
  },

  /* ─────────── B1 ─────────── */
  {
    id: 's-review-accept',
    domain: 'scene',
    title: '收到 code review 意见：接受时怎么回',
    cefr: 'B1',
    dependsOn: [],
    estMinutes: 12,
    source: SCENE_SOURCE,
    intro: `接受意见只要一个词：**Good catch.** 这是 PR 里出现频率最高的回应，比 "Thank you for your suggestion" 自然一百倍。

一个回复公式：**认同 + 已改 + 推上去了**

> Good catch — fixed and pushed.

别写 "I will fix it soon"，能改就直接改。`,
    items: [
      {
        en: 'Good catch — fixed.',
        zh: '说得好，已改。',
        note: '"Good catch" 是他发现了问题的标准肯定。',
        tags: ['scene:review', 'collocation:good_catch'],
      },
      {
        en: "Fair point. I'll update that.",
        zh: '有道理，我改一下。',
        note: '"Fair point" 表示我接受你的观点但不至于大喊"你说得对"。',
        tags: ['scene:review', 'collocation:fair_point'],
      },
      {
        en: "You're right, that's cleaner. Pushed.",
        zh: '你说得对，那样更干净。已经推了。',
        note: '"cleaner" 是评价代码时最常用的正面词之一。',
        tags: ['scene:review', 'register:code_review'],
      },
      {
        en: "Makes sense. Let me refactor that part and re-request review.",
        zh: '有道理，我把那部分重构一下再请你 review。',
        note: '"re-request review" 是 GitHub 上的具体动作。',
        tags: ['scene:review', 'collocation:refactor'],
      },
    ],
  },
  {
    id: 's-bug',
    domain: 'scene',
    title: '描述一个 bug：复现步骤、预期、实际',
    cefr: 'B1',
    dependsOn: [],
    estMinutes: 15,
    source: SCENE_SOURCE,
    intro: `写 issue 的固定结构，记住这四个词就够了：

- **Steps to reproduce** —— 复现步骤
- **Expected** —— 预期行为
- **Actual** —— 实际行为
- **Intermittent** —— 偶发

「在我机器上是好的」别说成 "It is good on my computer"，标准说法是 **It works on my machine**.`,
    items: [
      {
        en: 'Steps to reproduce: open settings, change the language, then navigate back.',
        zh: '复现步骤：打开设置，切换语言，然后返回。',
        note: '句首直接给标签，不要写成完整的 "The steps to reproduce are…"。',
        tags: ['scene:bug_report', 'register:issue'],
      },
      {
        en: 'Expected: the button stays disabled. Actual: it stays clickable.',
        zh: '预期：按钮保持禁用。实际：还可以点。',
        note: 'Expected / Actual 两行并置，是 issue 的标准格式。',
        tags: ['scene:bug_report'],
      },
      {
        en: 'It fails intermittently, roughly once in ten attempts.',
        zh: '偶发失败，大约十次里有一次。',
        note: '"intermittently" 是"偶发"的标准词，别用 sometimes 代替。',
        tags: ['scene:bug_report', 'collocation:intermittent'],
      },
      {
        en: "It works on my machine but fails in CI, so it's probably environment-related.",
        zh: '我本地是好的但 CI 挂了，所以大概和环境有关。',
        note: '"It works on my machine" 已经是一句程序员圈的黑话了。',
        tags: ['scene:bug_report', 'idiom:works_on_my_machine'],
      },
    ],
  },
  {
    id: 's-interrupt',
    domain: 'scene',
    title: '会议里礼貌插话、打断、接话',
    cefr: 'B1',
    dependsOn: [],
    estMinutes: 12,
    source: SCENE_SOURCE,
    intro: `插话不是没礼貌，**抢不到话才是真的损失**。四句万能：

- \`Sorry to jump in —\` 先道歉再抢
- \`Can I add something here?\` 最安全
- \`Just to build on that…\` 顺着上一个人说
- \`Sorry, I didn't want to lose this train of thought.\` 这个理由几乎没人会拒绝`,
    items: [
      {
        en: 'Sorry to jump in — quick question before we move on.',
        zh: '不好意思插一句——趁还没往下走，我有个小问题。',
        note: '"jump in" 是插话的标准动词。',
        tags: ['scene:meeting', 'collocation:jump_in'],
      },
      {
        en: 'Can I add something here?',
        zh: '我能补充一点吗？',
        note: '最短、最不容易出错的一句。',
        tags: ['scene:meeting'],
      },
      {
        en: 'Just to build on that — the same thing happens on Android.',
        zh: '顺着刚才说的补一句——安卓上也有同样的问题。',
        note: '"build on that" 表示承接，让对方觉得你在帮他而不是抢他。',
        tags: ['scene:meeting', 'collocation:build_on'],
      },
      {
        en: "Sorry, I didn't want to lose this train of thought.",
        zh: '抱歉，我怕这点想头一会儿就忘了。',
        note: '给插话一个理由，接受度极高。',
        tags: ['scene:meeting', 'idiom:train_of_thought'],
      },
    ],
  },
  {
    id: 's-uncertain',
    domain: 'scene',
    title: '给估计、表达不确定（别把话说满）',
    cefr: 'B1',
    dependsOn: ['g-future'],
    estMinutes: 13,
    source: SCENE_SOURCE,
    intro: `职场英语里，**把话说满比说错更危险**。给估计要会三件套：

1. 打折：\`roughly\` / \`about\` / \`a day or two\`
2. 加条件：\`assuming no other priorities come up\`
3. 留后路：\`I could be wrong — let me verify.\`

最后一句是保命句：先声明可能错，再说判断。`,
    items: [
      {
        en: 'I would say roughly a week, assuming no other priorities come up.',
        zh: '我估计大概一周，前提是没有别的优先级插进来。',
        note: '"assuming…" 给数字上保险。',
        tags: ['scene:estimate', 'hedging:assuming'],
      },
      {
        en: "It's probably a day or two of work, though I'd want to check first.",
        zh: '大概一两天的活，不过我得先确认一下。',
        note: '"though I\'d want to check" 是很自然的软抗拒。',
        tags: ['scene:estimate', 'hedging:probably'],
      },
      {
        en: "I'm not sure yet, but my guess is it's a timing issue.",
        zh: '我还不确定，但猜是时序问题。',
        note: '"my guess is…" 比 "I think" 更明确地标注这是猜测。',
        tags: ['scene:estimate', 'hedging:guess'],
      },
      {
        en: 'I could be wrong — let me verify before you rely on that.',
        zh: '我可能说错，你先别按这个来，我确认一下。',
        note: '极其实用的一句，尤其在被追问时。',
        tags: ['scene:estimate', 'hedging:could_be_wrong'],
      },
    ],
  },
  {
    id: 's-decline',
    domain: 'scene',
    title: '拒绝请求、协商延期（不伤人也不吃亏）',
    cefr: 'B1',
    dependsOn: ['g-modals'],
    estMinutes: 14,
    source: SCENE_SOURCE,
    intro: `拒绝的三个动作，缺一个都容易得罪人：

1. **不是不帮**：\`Happy to take it, but…\`
2. **给出真实约束**：\`…without dropping something else.\`
3. **把选择权交回去**：\`Which takes priority?\`

只说 "I can't" 会显得不配合；只说 "OK" 会把自己坑死。三件套一起用才成立。`,
    items: [
      {
        en: "I can't fit that in this sprint without dropping something else. Which takes priority?",
        zh: '这个周期塞不进这个，除非砍掉别的事。哪个优先？',
        note: '把矛盾摊到桌面上，让对方决定，是最专业的拒绝。',
        tags: ['scene:decline', 'function:escalate_choice'],
      },
      {
        en: "I'd rather not promise that until the API is stable. Can we revisit on Thursday?",
        zh: '在 API 稳定之前我不太想承诺。周四再聊行吗？',
        note: '"revisit" = 回头再议，比 postpone 更中性。',
        tags: ['scene:decline', 'collocation:revisit'],
      },
      {
        en: "Happy to take it, but it won't be done before next week.",
        zh: '可以接，但下周之前做不完。',
        note: '先答应意愿，再说明现实，接受度最高。',
        tags: ['scene:decline'],
      },
      {
        en: "That's outside what I can do by Friday. Would Monday work?",
        zh: '周五之前我做不到。周一可以吗？',
        note: '拒绝 + 反提议，一句话完成。',
        tags: ['scene:decline', 'function:counter_offer'],
      },
    ],
  },
  {
    id: 's-alternative',
    domain: 'scene',
    title: '技术讨论：提替代方案、讲权衡',
    cefr: 'B1',
    dependsOn: [],
    estMinutes: 14,
    source: SCENE_SOURCE,
    intro: `提反对意见最有效的句式不是 "I disagree"，而是：

> **What if we…?** —— 把反对包在提议里

讲权衡用这三句：
- \`The trade-off is…\` 代价是
- \`It adds one more moving part.\` 多一个要维护的东西
- \`I'd want a rollback plan.\` 我想要回滚方案`,
    items: [
      {
        en: 'What if we just cache it instead of adding another service?',
        zh: '如果我们直接缓存，而不是再加一个服务呢？',
        note: '"What if we…" 是提替代方案最不树敌的说法。',
        tags: ['scene:technical_discussion', 'function:propose_alternative'],
      },
      {
        en: 'The trade-off is we lose the ability to replay events.',
        zh: '代价是我们失去了重放事件的能力。',
        note: '"trade-off" 是讨论方案时的核心名词。',
        tags: ['scene:technical_discussion', 'collocation:trade_off'],
      },
      {
        en: "That works, though it does add one more moving part.",
        zh: '可行，不过确实多了一个要维护的部件。',
        note: '"moving part" 形容"多一个可能坏的东西"，非常地道。',
        tags: ['scene:technical_discussion', 'idiom:moving_part'],
      },
      {
        en: "The way I see it, we either ship it behind a flag or wait until next week.",
        zh: '我的看法是，要么用开关放出去，要么等到下周。',
        note: 'The way I see it + either…or，把权衡摆清楚。',
        tags: ['scene:technical_discussion', 'function:lay_out_tradeoff'],
      },
    ],
  },
  {
    id: 'g-future',
    domain: 'grammar',
    title: '将来表达：will / be going to / be about to',
    cefr: 'B1',
    dependsOn: [],
    estMinutes: 11,
    source: GRAMMAR_SOURCE,
    intro: `三个将来，差别在**你有多确定**：

- \`will\` —— 即时决定、承诺
- \`be going to\` —— 已有计划
- \`be about to\` —— 马上就要

"我明天做"在工作里最自然的是 \`I'll do it tomorrow.\`（承诺），而不是 I am doing it tomorrow（听起来像日程安排）。`,
    items: [
      {
        en: "I'll take a look first thing tomorrow.",
        zh: '我明天一早就看。',
        note: '"first thing tomorrow" 是高频时间短语。',
        tags: ['grammar:future', 'tense:will'],
      },
      {
        en: "We're going to roll it out to ten percent of users first.",
        zh: '我们打算先放给百分之十的用户。',
        note: '"roll out" = 发布/铺开。',
        tags: ['grammar:future', 'collocation:roll_out'],
      },
      {
        en: "I'm about to push the fix — hold on.",
        zh: '我马上推修复，稍等。',
        note: '"be about to" 比 "right now" 更强调即将发生。',
        wrong: 'I am about to pushing the fix.',
        tags: ['grammar:future', 'tense:be_about_to'],
      },
    ],
  },
  {
    id: 'g-passive',
    domain: 'grammar',
    title: '被动语态：描述"已修复""被阻塞"这类状态',
    cefr: 'B1',
    dependsOn: [],
    estMinutes: 11,
    source: GRAMMAR_SOURCE,
    intro: `技术讨论里被动语态频率极高，因为你关心的通常是**东西怎么了**，而不是**谁干的**。

- \`It's been fixed.\` 已经修好了
- \`It was deployed yesterday.\` 昨天部署的
- \`The PR has been merged.\` PR 已合并

注意时态还是那套：**have been done**（结果关乎现在）vs **was done**（交代过去）。`,
    items: [
      {
        en: "It's been fixed, but it hasn't been released yet.",
        zh: '已经修好了，但还没发版。',
        note: '修好（关乎现在）→ 没发（关乎现在），都用现在完成被动。',
        tags: ['voice:passive', 'tense:present_perfect'],
      },
      {
        en: 'The PR has been merged, so you can pull the latest.',
        zh: 'PR 已经合了，你可以拉最新的。',
        note: '"pull the latest" 是标准说法。',
        tags: ['voice:passive', 'collocation:pull_latest'],
      },
      {
        en: 'We were blocked by the missing credentials for most of the day.',
        zh: '我们今天大半天都因为缺凭据卡着。',
        note: '注意这里 by 表示"被谁/被什么"，和 be blocked on 不同。',
        tags: ['voice:passive', 'collocation:blocked_on'],
      },
    ],
  },

  /* ─────────── B2 ─────────── */
  {
    id: 's-disagree',
    domain: 'scene',
    title: '有异议时怎么反驳（不给对方下不来台）',
    cefr: 'B2',
    dependsOn: ['g-modals'],
    estMinutes: 14,
    source: SCENE_SOURCE,
    intro: `反驳的高阶技巧是**先接住，再转向**：

1. 接住：\`I see your point, but…\` / \`Agreed in principle, though…\`
2. 转向：\`…changing this would break the contract.\`
3. 请求更多信息：\`Can you walk me through why you'd prefer that?\`

最后一句是隐藏杀招——很多时候对方一旦要"走一遍理由"，自己就发现问题了。`,
    items: [
      {
        en: 'I see your point, but changing this would break the existing contract.',
        zh: '我理解你的意思，但改这个会破坏现有约定。',
        note: '"I see your point, but…" 是最基本的礼貌反驳。',
        tags: ['scene:disagree', 'function:concede_then_pivot'],
      },
      {
        en: "Can you walk me through why you'd prefer that? I might be missing something.",
        zh: '你能说说为什么更想要那样吗？我可能漏了什么。',
        note: '"walk me through" 比 explain 更形象，也更不逼人。',
        tags: ['scene:disagree', 'collocation:walk_through'],
      },
      {
        en: "Agreed in principle, though I'd do it in a separate PR to keep this one reviewable.",
        zh: '原则上同意，不过我会放到单独的 PR，让这个还能 review。',
        note: '"in principle" = 原则上，为分歧留空间。',
        tags: ['scene:disagree', 'collocation:in_principle'],
      },
      {
        en: "I'd rather keep it as is, because it's the only place that handles retries.",
        zh: '我倾向保持原样，因为这是唯一处理重试的地方。',
        note: '"as is" = 照原样，技术讨论里很常用。',
        tags: ['scene:disagree', 'idiom:as_is'],
      },
    ],
  },
  {
    id: 's-smalltalk',
    domain: 'scene',
    title: '同事闲聊：开场、接话、体面收场',
    cefr: 'B2',
    dependsOn: [],
    estMinutes: 12,
    source: SCENE_SOURCE,
    intro: `闲聊真正的难点不是开场，是**怎么收场**。

- 开场：\`How's your week going?\` / \`Any plans for the weekend?\`
- 接话：\`Oh nice, how did that go?\`（把球打回去）
- 收场：\`I'll let you get back to it.\`（我放你回去干活）

第三句是职场闲聊的黄金收尾，比突然沉默自然得多。`,
    items: [
      {
        en: "How's your week going? Mine's been a bit relentless.",
        zh: '你这周怎么样？我这边有点连轴转。',
        note: '先问再自曝，比只问一句更容易聊下去。',
        tags: ['scene:smalltalk'],
      },
      {
        en: 'Any plans for the weekend?',
        zh: '周末有什么安排吗？',
        note: '最安全的闲聊开场，几乎不会踩雷。',
        tags: ['scene:smalltalk'],
      },
      {
        en: "Oh nice — how did that go?",
        zh: '不错啊——后来怎么样？',
        note: '"how did that go" 是延续话题的万能接口。',
        tags: ['scene:smalltalk', 'function:keep_conversation'],
      },
      {
        en: "Sounds good — I'll let you get back to it.",
        zh: '听起来不错——那我先不打扰你了。',
        note: '体面收场的最佳一句。',
        tags: ['scene:smalltalk', 'function:close_conversation'],
      },
    ],
  },
  {
    id: 's-timeoff',
    domain: 'scene',
    title: '请假、临时走开、补时（远程协作必备）',
    cefr: 'B2',
    dependsOn: ['g-future'],
    estMinutes: 12,
    source: SCENE_SOURCE,
    intro: `远程团队里，"说清楚你什么时候在"比"解释为什么不在"重要。

- 提前说：\`I'll be out on Friday.\`
- 说明覆盖：\`Covering for me would be great if anything urgent comes up.\`
- 补时：\`I'll make up the time in the evening.\`（我会补回来）`,
    items: [
      {
        en: "I'm taking tomorrow morning off. I'll be back on Slack by two.",
        zh: '我明天上午请假，两点前回 Slack。',
        note: '"take time off" = 请假；给出回来的具体时间。',
        tags: ['scene:time_off', 'collocation:time_off'],
      },
      {
        en: "I'll be out for an hour — can you cover for me if anything urgent comes up?",
        zh: '我出去一小时——有急事的话你能帮我顶一下吗？',
        note: '"cover for someone" = 替人顶班。',
        tags: ['scene:time_off', 'collocation:cover_for'],
      },
      {
        en: "Something's come up. I'll make up the time this evening.",
        zh: '临时有点事，我今晚把时间补回来。',
        note: '"make up the time" 是"补工时"的固定说法。',
        tags: ['scene:time_off', 'collocation:make_up_time'],
      },
      {
        en: "I'm taking Friday off, so let me know today if you need anything from me.",
        zh: '我周五休息，需要我做什么今天告诉我。',
        note: '提前截断需求，避免休息日被打扰。',
        tags: ['scene:time_off'],
      },
    ],
  },
  {
    id: 'g-gerund',
    domain: 'grammar',
    title: '动词后接 to do 还是 doing：职场高频动词表',
    cefr: 'B2',
    dependsOn: [],
    estMinutes: 12,
    source: GRAMMAR_SOURCE,
    intro: `这类错误最影响"听起来像不像内行"，因为高频动词就那几个：

- 只接 **to do**：decide, need, plan, want, expect, agree, promise
- 只接 **doing**：consider, avoid, suggest, finish, keep, mind
- 意思会变：\`remember to do\`（记得去做）vs \`remember doing\`（记得做过）

职场里最容易错的是 **consider / suggest** 后面接 to do。`,
    items: [
      {
        en: "We're considering moving it to a separate service.",
        zh: '我们在考虑把它挪到单独的服务里。',
        note: 'consider + doing。',
        wrong: "We're considering to move it to a separate service.",
        tags: ['grammar:gerund', 'verb:consider'],
      },
      {
        en: 'I suggest running it locally before we touch production.',
        zh: '我建议先本地跑一遍再动生产。',
        note: 'suggest + doing（或 suggest that we run）。',
        wrong: 'I suggest to run it locally.',
        tags: ['grammar:gerund', 'verb:suggest'],
      },
      {
        en: 'We decided to postpone the migration.',
        zh: '我们决定推迟迁移。',
        note: 'decide + to do。',
        tags: ['grammar:infinitive', 'verb:decide'],
      },
    ],
  },
  {
    id: 'g-conditional',
    domain: 'grammar',
    title: '条件句：if 的三种强度（讨论后果时用）',
    cefr: 'B2',
    dependsOn: ['g-future'],
    estMinutes: 12,
    source: GRAMMAR_SOURCE,
    intro: `技术讨论里几乎每句话都在说"如果……就……"。三档：

- **真实可能**：\`If we deploy now, we'll break it.\`（会发生）
- **假设**：\`If we deployed now, we'd break it.\`（我没在建议，只是想说明）
- **过去遗憾**：\`If we had tested it, we wouldn't have shipped the bug.\`（已经发生）

第二档最有用——**用虚拟语气表达反对，比直接说 No 更不伤人**。`,
    items: [
      {
        en: "If we deploy now, we'll break the existing clients.",
        zh: '现在部署会搞坏现有客户端。',
        note: '第一条件句：真实可能，主句用 will。',
        tags: ['grammar:conditional', 'conditional:first'],
      },
      {
        en: "If we deployed now, we'd break the existing clients.",
        zh: '现在部署的话，会搞坏现有客户端。（暗示我不建议）',
        note: '第二条件句：假设语气，天然带"我不建议"的意思。',
        tags: ['grammar:conditional', 'conditional:second'],
      },
      {
        en: "If we had tested it on staging, we wouldn't have shipped this bug.",
        zh: '如果我们在预发测过，就不会把这个 bug 发出去了。',
        note: '第三条件句：已经发生的事，用于复盘。',
        tags: ['grammar:conditional', 'conditional:third'],
      },
    ],
  },
]

export const ALL_UNITS = UNIT_SEEDS

export const UNIT_BY_ID = new Map(UNIT_SEEDS.map((u) => [u.id, u]))

export function unitsByLevel(level: string): UnitSeed[] {
  const cap = cefrRank(level)
  return UNIT_SEEDS.filter((u) => cefrRank(u.cefr) <= cap)
}
