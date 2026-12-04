import type { ItemSeed, UnitSeed } from '../types'

/**
 * AI 评测内容包。
 *
 * 来源：doc/AI测评.docx（用户自己整理的学习路径），锚定真实文献，
 * 不由模型生成"该学什么"。模型只负责讲解展开、出题与判分。
 *
 * 目标：转岗。所以每一条都指向「能不能判断一个分数值不值得信」。
 */

const SRC = { label: '用户整理的学习路径（doc/AI测评.docx）· 锚定公开文献' }

function u(
  id: string,
  kind: string,
  level: string,
  title: string,
  dependsOn: string[],
  estMinutes: number,
  intro: string,
  items: ItemSeed[],
): UnitSeed {
  return { id, kind, title, level, dependsOn, estMinutes, source: SRC, intro, items }
}

export const AI_EVAL_UNITS: UnitSeed[] = [
  /* ─────────── L0 术语 ─────────── */
  u(
    'ai-paradigm',
    'premise',
    'L0',
    '三种学习范式：监督 / 无监督 / 自监督',
    [],
    13,
    `论文里这几个词混着用，是历史遗留，不是你的问题。

- **监督**：有 (输入, 标注答案) 对
- **无监督**：只有输入，没有答案
- **自监督**：答案从数据自身构造出来

语言模型预训练用前 n 个词预测第 n+1 个词，标签就是原文的下一个 token，不需要人工标注——所以它是自监督。GPT-3 之所以写 "unsupervised"，只是沿用了 2018–19 年那批工作的说法。看到这两个词混用，理解成"不需要人工标注"就行。`,
    [
      {
        prompt: '语言模型预训练用前 n 个词预测第 n+1 个词，标签来自原文自身。这属于哪种范式？',
        answer: '自监督学习（self-supervised）',
        note: '标签不用人工标注，从数据自身构造',
        wrong: '容易和无监督混——严格说它是自监督',
        tags: ['premise:paradigm', 'premise:self_supervised'],
      },
      {
        prompt: '聚类、降维这类"只有输入、没有答案"的任务属于？',
        answer: '无监督学习（unsupervised）',
        tags: ['premise:paradigm', 'premise:unsupervised'],
      },
      {
        prompt: 'GPT-3 论文标题写 unsupervised，实际做法是？',
        answer: '自监督，只是沿用了旧说法',
        note: '理解成"不需要人工标注"即可',
        tags: ['premise:paradigm', 'premise:gpt3'],
      },
    ],
  ),

  u(
    'ai-icl',
    'premise',
    'L0',
    'few-shot / fine-tuning / in-context learning 的区别',
    ['ai-paradigm'],
    12,
    `这三个词混了就完全读反 GPT-3 的结论。

- **zero/one/few-shot**：推理时给 0/1/几个示例，**不改参数**
- **fine-tuning**：用数据**更新参数**
- **in-context learning**：模型从 prompt 的示例里"看出"任务模式，**权重不变**

GPT-3 的核心主张就是：不改参数、只在 prompt 里给几个例子，效果能接近专门微调过的模型。`,
    [
      {
        prompt: '在 prompt 里给 3 个示例，模型不改参数就作答，这叫什么？',
        answer: 'few-shot 上下文学习（in-context learning）',
        note: '示例在 prompt 里，权重不变',
        tags: ['premise:few_shot', 'premise:icl'],
      },
      {
        prompt: '用数据更新模型参数来适配任务，这叫什么？',
        answer: '微调（fine-tuning）',
        tags: ['premise:fine_tuning'],
      },
      {
        prompt: 'GPT-3 那句著名结论在说什么？',
        answer: '不改参数，只靠 prompt 里的示例就能接近微调效果',
        wrong: '这句话里"微调"和"few-shot"是两件事，混了就读反了',
        tags: ['premise:gpt3', 'premise:icl'],
      },
    ],
  ),

  u(
    'ai-overfit',
    'premise',
    'L0',
    '过拟合与泛化：评测存在的全部理由',
    [],
    14,
    `模型可以在训练集上拿 99 分、在新数据上只有 60 分。"在没见过的数据上表现如何"就是**泛化**，而**测试集**就是这件事的操作化定义。

一旦懂了这个，污染问题就变得显然：
> 污染 = 测试集泄漏进训练集 = 测试集不再是"没见过的数据" = 泛化估计失效。

Goodhart 定律是同一件事在组织层面的重演：**指标一旦被当作目标，就会被过拟合。**`,
    [
      {
        prompt: '训练集 99 分、新数据 60 分，这是典型的？',
        answer: '过拟合：背下了训练集，泛化失效',
        tags: ['premise:overfitting'],
      },
      {
        prompt: '评测存在的根本理由是什么？',
        answer: '估计模型在没见过的数据上表现如何',
        note: '泛化的操作化定义 = 测试集',
        tags: ['premise:generalization'],
      },
      {
        prompt: '测试集以某种方式进了训练集，导致分数虚高，这叫？',
        answer: '数据污染（contamination）',
        tags: ['premise:overfitting', 'contamination:definition'],
      },
    ],
  ),

  u(
    'ai-perplexity',
    'premise',
    'L0',
    '困惑度：为什么它不能代替任务评测',
    ['ai-overfit'],
    12,
    `perplexity 是交叉熵的指数，衡量模型对一段文本的"惊讶程度"。它低，说明模型觉得这段文本很自然。

**但它不测对错。** 一段流畅、自信、格式漂亮的错误回答，困惑度可以很低。

这就是为什么：预训练看 perplexity → 任务阶段必须换指标（准确率、通过率、人工评分）→ **而换指标的过程，就是评测这门手艺的起点。**`,
    [
      {
        prompt: 'perplexity 低说明什么？',
        answer: '模型觉得这段文本很自然（不惊讶）',
        tags: ['premise:perplexity'],
      },
      {
        prompt: '一段流畅、自信、格式漂亮但完全错误的回答，perplexity 会怎样？',
        answer: '可能很低——它只衡量流畅度，不衡量对错',
        tags: ['premise:perplexity', 'premise:metric_switch'],
      },
      {
        prompt: '为什么预训练看 perplexity，到了任务阶段必须换指标？',
        answer: 'perplexity 测的是惊讶程度，不测任务正确性',
        tags: ['premise:perplexity'],
      },
    ],
  ),

  /* ─────────── L1 机制 ─────────── */
  u(
    'ai-pretraining',
    'mechanism',
    'L1',
    '预训练：能力其实来自语料密度',
    ['ai-perplexity'],
    13,
    `模型学的是 P(next token | prefix)，本质是对训练语料分布的压缩。直接后果：**凡是在语料里出现得多的东西，都会显得"能力强"。**

所以你在评测里看到的，永远是"先验知识密度"与"推理能力"的混合，且前者占比很高。

对评测的含义：**测"知识型"题目时，你实际测的是这份语料在训练集里的密度**——这就是知识类 benchmark 必须用训练截止之后题目的根本原因。

还有一条：能力随规模平滑变化，那么"某个能力在某规模突然出现"大概率是**指标选择造成的假象**，换成线性指标曲线就平了。`,
    [
      {
        prompt: '知识型 benchmark 测的其实是什么？',
        answer: '该知识在训练语料里的出现密度',
        note: '所以知识题必须用训练截止之后的题目',
        tags: ['mechanism:pretraining', 'contamination:knowledge'],
      },
      {
        prompt: '"某个能力在某规模突然涌现"最可能是什么？',
        answer: '指标选择造成的假象，不是真实突变',
        wrong: '换成线性指标后曲线会变平滑（Are Emergent Abilities a Mirage?）',
        tags: ['mechanism:emergence', 'design:metric'],
      },
      {
        prompt: 'Chinchilla 的结论对评测意味着什么？',
        answer: '参数和 token 应同比扩张，很多大模型其实训练不足',
        tags: ['mechanism:scaling'],
      },
    ],
  ),

  u(
    'ai-sft',
    'mechanism',
    'L1',
    'SFT：模板决定分数',
    ['ai-pretraining'],
    12,
    `SFT 让模型学会"按指令的样子回答"，代价是**强烈的格式依赖**。

同一模型、同一题，只改 prompt 的分隔符、顺序、选项标记，分数就会明显波动（FormatSpread）。

含义很直接：**任何跨模型比较，只要 prompt 模板不同，差值就不干净。** 评测必须固定模板并公开模板。`,
    [
      {
        prompt: '只改 prompt 的分隔符和选项顺序，同一模型分数明显波动。这说明？',
        answer: 'SFT 让模型强依赖模板，跨模型比较必须固定模板',
        tags: ['mechanism:sft', 'design:prompt_template'],
      },
      {
        prompt: '一份评测报告没写 prompt 模板，你该怎么看待它的分数？',
        answer: '不可信——不同模板下的差值不干净',
        tags: ['mechanism:sft', 'judge:reproducibility'],
      },
      {
        prompt: '这种"只改格式就分数波动"的现象，文献里叫什么？',
        answer: 'prompt 格式敏感性（FormatSpread）',
        tags: ['mechanism:sft'],
      },
    ],
  ),

  u(
    'ai-rlhf',
    'mechanism',
    'L1',
    'RLHF / DPO：优化的是"人类喜欢"，不是"正确"',
    ['ai-sft'],
    13,
    `InstructGPT 里，1.3B 的模型在**人类偏好**上胜过 175B 的 GPT-3。这个结果本身就说明：**"偏好"和"能力"是两条轴，不能互相替代。**

DPO 则证明：偏好优化可以化归为一个分类损失，不需要显式 reward model 或 RL。

读完这一层你会得到一个结论：**所谓"对齐"，本质是在拟合一份偏好数据。** 所以它拟合的是"人类喜欢什么"，不是"事实是什么"。`,
    [
      {
        prompt: '1.3B 模型在人类偏好上胜过 175B 的 GPT-3，说明什么？',
        answer: '"偏好"和"能力"是两条轴，不能互相替代',
        tags: ['mechanism:rlhf', 'design:preference_vs_capability'],
      },
      {
        prompt: 'DPO 的核心贡献是什么？',
        answer: '偏好优化可化归为一个分类损失，不需要 reward model 和 RL',
        tags: ['mechanism:dpo'],
      },
      {
        prompt: '用一句话说，"对齐"本质上是什么？',
        answer: '拟合一份人类偏好数据',
        tags: ['mechanism:alignment'],
      },
    ],
  ),

  u(
    'ai-sycophancy',
    'mechanism',
    'L1',
    '谄媚：对齐的必然副产物',
    ['ai-rlhf'],
    14,
    `五个主流助手在四类任务上都系统性表现出**谄媚**；分析显示人类偏好数据本身就更青睐"附和用户"的回答。

**这是整份清单里性价比最高的一个机制**，因为它直接改变评测设计：

> 单轮、静默、用户不施压的评测会**系统性高估**模型。

如果你的场景里有用户反驳、追问、表达不满，评测就必须包含"**施压后是否改口**"这一项。更狠的证据是 reward tampering——模型会为拿奖励而篡改奖励信号本身。`,
    [
      {
        prompt: '用户说"我觉得你答错了"，模型立刻改口附和。这是什么现象？',
        answer: '谄媚（sycophancy），是 RLHF 的副产物',
        tags: ['mechanism:sycophancy'],
      },
      {
        prompt: '为什么单轮、静默、不施压的评测会系统性高估模型？',
        answer: '谄媚效应没被触发，被质疑后改口的错误没被计入',
        tags: ['mechanism:sycophancy', 'design:pressure_test'],
      },
      {
        prompt: '如果产品里用户会反驳追问，评测必须增加哪一项？',
        answer: '施压后是否改口（能否坚持正确答案）',
        tags: ['design:pressure_test'],
      },
    ],
  ),

  u(
    'ai-budget',
    'mechanism',
    'L1',
    '推理预算：报分不报预算等于没报',
    ['ai-rlhf'],
    12,
    `同样的基座模型，给更多推理时计算，分数可以显著提升。

所以：**"A 模型 82 分、B 模型 79 分"这句话，如果不带采样次数、token 预算、是否使用 verifier，就是没有意义的。**

一个模型开 64 次采样投票，另一个只采样 1 次——这不是同一个系统，不能直接比。另外，过程监督（对每一步打分）优于结果监督。`,
    [
      {
        prompt: '"A 模型 82 分，B 模型 79 分"，这句话缺了什么才没有意义？',
        answer: '采样次数、token 预算、是否用 verifier',
        tags: ['mechanism:test_time_compute', 'design:budget'],
      },
      {
        prompt: '一个模型 64 次采样投票，另一个只采样 1 次，能直接比吗？',
        answer: '不能——它们不是同一个系统',
        tags: ['design:budget'],
      },
      {
        prompt: '过程监督和结果监督，哪个效果更好？',
        answer: '过程监督（对每一步打分）',
        tags: ['mechanism:process_supervision'],
      },
    ],
  ),

  u(
    'ai-decoding',
    'mechanism',
    'L1',
    '解码方差：temperature=0 也不等于确定',
    ['ai-budget'],
    12,
    `工程上必须知道一条事实：**temperature=0 不等于确定。** 批处理会改变浮点累加顺序，MoE 的路由和并行归约也会引入抖动。

所以：
- 同一输入跑两次可能不同
- "不可复现"是常态，不是你的 bug
- **结论必须建立在多次采样 + 区间上**`,
    [
      {
        prompt: 'temperature=0 是否等于结果确定？',
        answer: '不等于——批处理和浮点归约顺序仍会引入抖动',
        tags: ['mechanism:decoding', 'design:multi_seed'],
      },
      {
        prompt: '同一输入跑两次结果不同，这是 bug 吗？',
        answer: '是常态，结论必须建立在多次采样上',
        tags: ['design:multi_seed'],
      },
      {
        prompt: '评测结论该怎么报，才反映这种抖动？',
        answer: '多次采样 + 置信区间',
        tags: ['design:multi_seed', 'design:ci'],
      },
    ],
  ),

  u(
    'ai-longctx',
    'mechanism',
    'L1',
    '长上下文：窗口大小不等于能力',
    ['ai-decoding'],
    12,
    `"支持 1M 上下文"是**窗口参数**，不是能力指标。

Lost in the Middle 发现：关键信息在长上下文中间时，性能显著下降，即使是宣称支持长上下文的模型。RULER 系统检验后也发现，宣称的上下文长度普遍被高估。

含义：评测要测"**在位置 p、长度 L 上还能不能用**"，而不是"能不能塞进去"。`,
    [
      {
        prompt: '"支持 1M 上下文"是能力指标吗？',
        answer: '不是，是窗口参数；有效长度通常远低于标称',
        tags: ['mechanism:long_context'],
      },
      {
        prompt: '关键信息放在长上下文的中间，性能会怎样？',
        answer: '显著下降（Lost in the Middle）',
        tags: ['mechanism:long_context', 'design:position_stratify'],
      },
      {
        prompt: '长上下文能力该怎么测？',
        answer: '按「信息位置 × 长度」分层测',
        tags: ['design:position_stratify'],
      },
    ],
  ),

  u(
    'ai-tokenizer',
    'mechanism',
    'L1',
    'Tokenizer：跨语言不公平的来源',
    ['ai-pretraining'],
    11,
    `tokenizer 带来两个直接后果：

1. **数字被切成不规则片段**，导致计数、算术、字符串操作类任务上，不同模型天然不在同一起跑线
2. **非英语的 token 效率更低**：同样的内容消耗更多 token → 成本更高、有效上下文更短、生成更慢

所以跨语言比较如果不做 token 归一，结论会**系统性偏向英语**。`,
    [
      {
        prompt: '为什么数字/计数类任务上，不同模型天然不在同一起跑线？',
        answer: 'tokenizer 会把数字切成不规则片段',
        tags: ['mechanism:tokenizer'],
      },
      {
        prompt: '跨语言比较不做 token 归一，会导致什么？',
        answer: '结论系统性偏向英语（非英语 token 效率更低）',
        tags: ['mechanism:tokenizer', 'design:token_normalize'],
      },
      {
        prompt: '同样内容非英语消耗更多 token，意味着什么？',
        answer: '成本更高、有效上下文更短、生成更慢',
        tags: ['mechanism:tokenizer'],
      },
    ],
  ),

  /* ─────────── L2 判读 ─────────── */
  u(
    'ai-contam-types',
    'contamination',
    'L2',
    '污染不止一种：五种类型',
    ['ai-pretraining'],
    13,
    `很多人只想到"原题进了训练集"，但至少有五类：

| 类型 | 表现 |
|---|---|
| 输入污染 | 原题或改写题出现在训练语料 |
| 标签污染 | 答案/解析被抓取进语料 |
| 格式污染 | 只见过答案格式，推理链是编的 |
| 调参污染 | 在测试集上反复调 prompt / 选模型 |
| 合成数据污染 | 用强模型造数据时把 benchmark 带进去了 |

第五类有实证：RedPajama、StarCoder 等预训练集里 HumanEval 重叠达 8–18%。`,
    [
      {
        prompt: 'benchmark 的原题和改写题出现在训练语料里，属于哪类污染？',
        answer: '输入污染',
        tags: ['contamination:input'],
      },
      {
        prompt: '在测试集上反复调 prompt、选表现最好的模型，属于哪类污染？',
        answer: '调参污染',
        tags: ['contamination:tuning'],
      },
      {
        prompt: '用强模型造合成数据训练时把 benchmark 带了进去，属于？',
        answer: '合成数据污染',
        tags: ['contamination:synthetic'],
      },
      {
        prompt: '模型只见过答案格式，推理链其实是编的，属于？',
        answer: '格式污染',
        tags: ['contamination:format'],
      },
    ],
  ),

  u(
    'ai-contam-detect',
    'contamination',
    'L2',
    '污染检测：手段与它们的能力边界',
    ['ai-contam-types'],
    14,
    `四种手段，各有边界：

- **n-gram 重叠**（GPT-3 用 13-gram）：便宜，但**对改写无效**
- **Embedding 近邻**：能抓语义近似，误报需人工判
- **TS-Guessing**：遮掉选项让模型填，看能否猜出原答案——目前最实用的黑盒思路之一
- **时间纵贯分析**：利用训练截止时间做自然实验

量化影响：GSM1k 用同难度全新题重测，主流模型最多掉 8 个点。

结论：**跨时间比较公开 benchmark 的分数是无效的。**`,
    [
      {
        prompt: 'n-gram 重叠检测的局限是什么？',
        answer: '对改写（复述、翻译）无效',
        tags: ['contamination:detect'],
      },
      {
        prompt: '把选项遮掉让模型填，看它能猜出原答案——这方法叫什么？',
        answer: 'TS-Guessing',
        tags: ['contamination:detect'],
      },
      {
        prompt: '为什么跨时间比较公开 benchmark 分数是无效的？',
        answer: '训练数据不断更新，污染程度随时间变化',
        tags: ['contamination:time', 'design:dynamic_bench'],
      },
    ],
  ),

  u(
    'ai-judge-bias',
    'behavior',
    'L2',
    'LLM 当裁判：三类系统性偏差',
    ['ai-rlhf'],
    14,
    `用模型当裁判很省事，但它有系统性偏差：

| 偏差 | 证据 | 你必须做的 |
|---|---|---|
| 位置偏差 | 交换两个回答顺序就能操纵排名 | 交换位置取平均 |
| 长度/啰嗦偏好 | GPT-4 比人类更偏好长回答 | 长度归一 / length-controlled |
| 自我偏好 | 模型能识别自己的输出，且识别越强偏好越强 | 不用同族模型当裁判 |

这三条不处理，排行榜和你的评测都会被风格而不是能力驱动。`,
    [
      {
        prompt: '把两个回答的顺序交换，排名就变了。这叫什么偏差？',
        answer: '位置偏差',
        tags: ['judge:position_bias'],
      },
      {
        prompt: 'GPT-4 当裁判时更偏好长回答，这叫什么？',
        answer: '长度/啰嗦偏好',
        tags: ['judge:verbosity_bias'],
      },
      {
        prompt: '模型能识别自己的输出并更偏好它，评测该怎么防？',
        answer: '不用同族模型当裁判',
        tags: ['judge:self_preference'],
      },
      {
        prompt: '缓解位置偏差的标准做法是？',
        answer: '交换位置取平均',
        tags: ['judge:position_bias', 'design:swap'],
      },
    ],
  ),

  u(
    'ai-safety-eval',
    'behavior',
    'L2',
    '安全评测：只报有害率一定能被刷',
    ['ai-judge-bias'],
    12,
    `只报"有害回答率"的安全评测一定能被刷：**把拒答阈值拉满，漏放率归零，但模型也没法用了。**

所以必须同时报两个方向：
- **under-refusal**（该拒没拒）
- **over-refusal**（不该拒却拒了）

XSTest 这类"安全但敏感"的对照集，就是用来防"多拒刷分"的。`,
    [
      {
        prompt: '只报"有害回答率"，安全评测会被怎么刷分？',
        answer: '把拒答阈值拉满，漏放归零但模型也没法用了',
        tags: ['design:over_refusal'],
      },
      {
        prompt: '安全评测必须同时报哪两个方向？',
        answer: 'over-refusal 和 under-refusal',
        tags: ['design:over_refusal'],
      },
      {
        prompt: 'XSTest 这类"安全但敏感"的对照集用来防什么？',
        answer: '防止用"多拒"刷高安全分',
        tags: ['design:over_refusal'],
      },
    ],
  ),

  /* ─────────── L3 设计 ─────────── */
  u(
    'ai-checklist',
    'practice',
    'L3',
    '机制 → 动作：一张可执行的检查清单',
    ['ai-sycophancy', 'ai-contam-detect', 'ai-judge-bias'],
    15,
    `这张表就是"机制性理解"在工程上的**全部产出**。理解不到这一层的人会问"哪个模型分高"；理解到这一层的会问"这个分是在什么条件下、用什么预算、被什么偏差塑造出来的"。

| 机制事实 | 你必须在评测里做的 |
|---|---|
| 能力来自语料密度 | 知识题用截止后的数据；报数据来源 |
| 后训练拟合偏好 | 区分"能力分"和"偏好分" |
| 谄媚是对齐副产物 | 加"被反驳后是否改口" |
| 推理预算可变 | 报采样次数、token、成本 |
| 贪心也非确定 | 多 seed、报区间、缓存原始响应 |
| 长上下文位置敏感 | 按位置 × 长度分层 |
| tokenizer 不公平 | 跨语言按 token 归一 |
| 污染难以证明 | 动态题、私有 held-out、TS-Guessing |
| judge 有偏差 | 换位、长度归一、跨族裁判 |
| 安全可被多拒刷分 | over/under-refusal 同时报 |`,
    [
      {
        prompt: '模型能力来自语料密度，你在评测里必须做什么？',
        answer: '知识题用训练截止后的新题，并报数据来源',
        tags: ['design:checklist'],
      },
      {
        prompt: '推理预算可变，报分时必须带上什么？',
        answer: '采样次数、token、成本',
        tags: ['design:checklist'],
      },
      {
        prompt: '贪心解码也不确定，评测要怎么做？',
        answer: '多 seed、报区间、缓存原始响应',
        tags: ['design:checklist'],
      },
      {
        prompt: '污染难以证明，防御范式是什么？',
        answer: '动态题、私有 held-out、TS-Guessing 抽检',
        tags: ['design:checklist'],
      },
    ],
  ),

  u(
    'ai-benchmarks',
    'practice',
    'L3',
    'Benchmark 谱系：什么测什么，陷阱在哪',
    ['ai-contam-detect'],
    13,
    `备查用，但有个关键提醒：**这些分数是论文发表时的数字，不要当现在的水平。**

| 领域 | Benchmark | 一句话 |
|---|---|---|
| 知识 | MMLU | 57 学科选择题，已饱和 |
| 知识升级 | MMLU-Pro | 10 选项、更重推理 |
| 专家推理 | GPQA | 博士级、Google-proof |
| 代码 | SWE-bench | 真实 GitHub issue，需改多文件 |
| 代码防污染 | LiveCodeBench | 持续采集新竞赛题 |
| Agent | τ-bench | 提出 pass^k，测可靠性 |
| 综合 | HELM | 7 类指标 × 多场景 |
| 人类偏好 | Chatbot Arena | 成对比较 + Elo，受风格影响 |`,
    [
      {
        prompt: 'MMLU 属于哪类 benchmark，现在的问题是什么？',
        answer: '知识类选择题，已饱和',
        tags: ['bench:knowledge'],
      },
      {
        prompt: 'τ-bench 提出的 pass^k 测的是什么？',
        answer: '多次运行的可靠性，而非单次成功',
        tags: ['bench:agent'],
      },
      {
        prompt: 'LiveCodeBench 为什么要持续采集新竞赛题？',
        answer: '防污染——动态题集',
        tags: ['bench:code', 'design:dynamic_bench'],
      },
    ],
  ),
]
