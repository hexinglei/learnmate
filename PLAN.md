# LearnMate — 项目计划

> 一个只给自己用的 iOS PWA 英语学习助手。
> 核心不是"AI 陪你聊天"，而是：**建档 → 摸底 → 排课 → 每天教 → 出作业 → 到点催 → 夸或骂 → 回写档案**。
> 文档状态：v1 待确认后开工。

---

## 1. 定位

| 项 | 决定 |
|---|---|
| 用户 | 单人（作者本人），iPhone，不分享 |
| 形态 | PWA，添加到主屏幕，独立运行 |
| 目标语言 | 英语 |
| 首期目标 | 工作 + 日常交流，**内容域聚焦计算机/软件工程** |
| 交付渠道 | 静态托管（Cloudflare Pages），不走 App Store、不需要 Apple 开发者账号 |
| 后端 | **v1 零后端**。数据全在本地 IndexedDB |

### 1.1 为什么是 PWA（而不是原生）

- 免 App Store 审核、免 688 元/年开发者账号、免签名
- 改一行代码推上去就更新，不用发版
- 代价见 §3 的 iOS 硬约束，这些必须提前接受

---

## 2. 核心流程（定稿）

```
① 目标澄清      把模糊目标压成「目标 + 期限 + 可验收标准」
      ↓
② 锚定          目标 → 目标族 → 既有结构（考纲 / CEFR / 真实语料 / 功能大纲）→ 能力图谱
      ↓
③ 摸底          客观题为主，产出「水平档位 + 错题画像」双输出
      ↓
④ 排课          图谱按画像裁剪；**只排第一周**，之后滚动重排
      ↓
⑤ 每日闭环      复习（SRS 到期）→ 教学 → 作业 → 判分 → 结算（夸 / 毒舌）
      ↑                                    ↓
      └──────────── 回写档案（水平、错题簇、完成率、卡点）
      ↓
⑥ 答疑          独立通道，可一键收藏成卡片进复习池
      ↓
⑦ 每周重排      按实际完成情况与错题变化重算路径
```

**与用户原始 6 步的差异（已确认）：**
1. 加了 **⑤ 的复习环**：每天先复习到期内容再推进。语言学习不复习，前四步全部白做。
2. **④ 只排一周**，不排全程。第一周结束必然要修正，一次性排 90 天是精确规划一条不会走的路。
3. **② 不漏拓扑**：知识不是集合是 DAG。语法点有硬依赖，单元必须带 `dependsOn`，顺序不能交给模型临场判断。

---

## 3. 关键约束（iOS PWA 的真实边界）

这些是设计输入，不是风险提示——所有方案都要绕着它们建。

| 约束 | 后果 | 应对 |
|---|---|---|
| 必须 HTTPS 才能「添加到主屏幕」 | 不能拿局域网 IP 装 | 静态托管到 Cloudflare Pages |
| **独立 PWA 与 Safari 存储隔离** | 快捷指令跳回 Safari 读不到 PWA 数据 | 提醒只做"催你去打开 App"，判定在 App 内 |
| 无 Background Sync / 无 Notification Triggers | **不能定时发本地通知** | v1 用 iOS 快捷指令/提醒事项；v2 再考虑 Web Push |
| 后台进程会被系统杀掉 | `setTimeout` 定时不可靠 | 不做任何依赖后台的计时 |
| 存储可能被系统或用户清空 | 学习记录全丢 | 强制备份提醒 + JSON 导出/导入 |
| 冷启动是全新进程 | 首屏慢就像坏 App | 首屏骨架屏，IndexedDB 读取优先，不做网络阻塞渲染 |
| 麦克风需用户手势触发 | 口语练习交互受限 | 口语排 v2 |

**结论：v1 零后端可行。** 唯一的"漏"是到点提醒需要多一步手动切回 App，先接受，用一周再决定要不要为它上 Cloudflare Worker + Web Push。

---

## 4. 技术形态

### 4.1 栈

| 层 | 选择 | 理由 |
|---|---|---|
| 构建 | Vite + TypeScript | 快，静态产物 |
| UI | React + **手写 CSS**（`src/styles.css`） | 样式量小；安全区与 iOS 防缩放需要精确控制，手写比 Tailwind 直接。放弃 Tailwind（见 README 取舍表） |
| 路由 | react-router `HashRouter` | 静态托管不需要服务端 rewrites |
| 存储 | **Dexie (IndexedDB)** + `dexie-react-hooks` | 无需额外状态库，`useLiveQuery` 直接驱动 UI |
| PWA | **手写 `public/sw.js`** + 手写 manifest | 放弃 `vite-plugin-pwa`：其 Workbox 依赖树在本机 pnpm 环境解析失败，而我们只需要「缓存同源静态资源、永不碰 API」，60 行更可控 |
| 包管理 | pnpm，**强制 `nodeLinker: hoisted`**（`pnpm-workspace.yaml`） | pnpm 默认布局下 Node 解析不到 Vite 8 的 `rolldown` 等子依赖 |
| 内容渲染 | `react-markdown` | 教学内容由 LLM 产出 markdown |
| 流式 | 原生 `fetch` + SSE 手写解析 | OpenAI 兼容协议，不引 SDK，省体积 |
| 托管 | Cloudflare Pages | 免费、自动 HTTPS、无需自建服务器 |

不引入：Redux、UI 组件库、LLM SDK、图表库。这个规模的 App 用不上。

### 4.2 模型接入

- 端点：`https://api.deepseek.com/chat/completions`（OpenAI 兼容）
- 模型：`deepseek-flash`（便宜、支持视觉，后续可加错题截图识别）
- 上下文 1M、单次输出上限 384K，成本对本项目不构成约束
- **高峰时段 UTC 01–04 / 06–10（北京时间 9–12、14–18），其余时段半价**。晚间学习天然错峰
- 成本估算：一天一次会话约 2 万输入 + 1 万输出 → **约 0.1–0.2 元/天，月均 3–6 元**

#### M0 已验证（2026-11-28）

**① CORS：通过，浏览器可直连。** 对 `POST /chat/completions` 发预检 `OPTIONS`（带 `Origin: https://example.com`），返回 200 且：

```
access-control-allow-origin: https://example.com   ← 回显请求 Origin
access-control-allow-methods: POST
access-control-allow-headers: authorization,content-type
access-control-allow-credentials: true
vary: origin, access-control-request-method, access-control-request-headers
```

错误响应（401）同样带回显的 CORS 头，说明不是只在成功路径上放行。**结论：v1 保持零后端，不需要 Worker 代理。**

> 注意：只放行 `POST` 与 `authorization,content-type` 两个请求头。不要给模型请求加自定义头，否则会触发新的预检失败。

**② 思考模式与判分参数：已确认。**

| 用途 | 参数 |
|---|---|
| 关闭思考 | `{"thinking": {"type": "disabled"}}` |
| 开启思考 | `{"thinking": {"type": "enabled"}}` + `reasoning_effort: low/high/max` |
| 强制 JSON | `{"response_format": {"type": "json_object"}}`，**必须同时在 system 里要求输出 JSON**，否则内容会被替换成空格 |
| 确定性判分 | 关思考后 `temperature: 0`（思考模式下 temperature 无效） |

思考模式默认开启且 `effort=high`。**教学与判分必须显式关闭**，否则首字延迟不可接受。

**③ 流式：协议已确认。** `stream: true` 走 SSE，以 `data: [DONE]` 结束；增量在 `choices[0].delta.content`，思考内容在 `delta.reasoning_content`。iOS Safari 上的实际稳定性由自检页在真机验证。

其他已确认：`max_tokens` 上限 384K，非思考模式默认 8K、思考模式默认 64K；`frequency_penalty` / `presence_penalty` 已废弃，传了也不生效。

### 4.3 API 层隔离（重要）

所有模型调用收敛到 `src/lib/llm/` 单一适配器：

```
llm/
  client.ts      // 统一入口 streamChat(), judge()
  providers/
    deepseek.ts  // 直连实现
    proxy.ts     // 走 Worker 的备选实现（CORS 不成立时启用）
```

**切换 provider 只改一行配置。** 这样 CORS 验证失败不是方案失效，只是一个分支。

### 4.4 API Key 存储

- 存 IndexedDB，明文，仅本机
- 用户已明确接受移动端暴露 key 的风险
- 设置页常驻一条提示：key 只会发往 `api.deepseek.com`，不含任何第三方
- 不做任何遥测、不上报

---

## 5. 数据模型

Dexie 表设计（`db.ts`）：

### 5.1 档案与设置

```
profile            // 单例 id='me'
  goalKind         'exam' | 'work_daily' | 'travel' | 'general'
  goalText         原话
  deadline         可选日期
  acceptance       可验收标准（人话，如"能独立回复一条 code review 评论"）
  dailyMinutes     每日预算
  cefrSelf         自评档
  cefrMeasured     摸底档
  cefrCurrent      当前档（随进度更新）
  personaLevel     0 温和 / 1 损友 / 2 毒舌
  profileNote      滚动档案摘要（见 §7）

settings           // 单例
  apiBase, apiKey, teachModel, judgeModel, thinkingMode
  lastBackupAt, backupRemindDays
```

### 5.2 能力图谱与内容

```
units              // 图谱节点，目标无关
  id
  domain           'grammar' | 'scene' | 'phrase' | 'listening'
  title
  cefr             'A1'..'C2'
  dependsOn        string[]        // DAG 的关键字段
  estMinutes
  source           { label, url }  // 可追溯，UI 必须展示
  content          markdown 讲义（LLM 填充或人工）

cards              // 句式卡片 = SRS 单位
  id, unitId
  front / back / note
  source
  due, interval, ease, reps, lapses
  状态机：新卡 → 学习中 → 复习中 → 已掌握
```

**为什么 `units` 与目标解耦**：同一个语法点同时服务考研、开会、点餐。目标只决定**权重与路径**，不复制内容。学到一半改目标时不重置。

### 5.3 学习过程

```
plans              // 周计划快照
  id, weekStart, unitIds[], rationale, status

sessions           // 每日会话
  id, date, phase('review'|'teach'|'homework'|'settle')
  unitIds[], status, minutes

attempts           // 每次作答（最重要的数据）
  id, date, unitId, cardId
  type('fill'|'choice'|'translate'|'rewrite'|'reply')
  prompt, answer, score, verdict('ok'|'partial'|'bad')
  errorTags[]      // ['tense:past_perfect', 'collocation:make_do']
  feedback, refAnswer

errorStats         // 错题画像聚合
  tag, count, lastAt, sampleAttemptIds[]

messages           // 答疑记录
  id, role, content, savedAsCardId?
```

`attempts.errorTags` 是整个系统的核心资产：它同时喂给 ① 明日计划、② 档案摘要、③ 教学内容生成。没有它，"根据你实际情况"就是一句空话。

---

## 6. 锚定体系

### 6.1 证据等级

**权威 = 可检查。** 四条功能性标准：可追溯、有边界、稳定、可验收。

| 级 | 来源 | 用法 | v1 |
|---|---|---|---|
| 1 | 制度性权威（考研/四六级/雅思/托福考纲） | 有明确词表与题型，可直接内置 | 只留接口，不内置 |
| 2 | 标准框架 **CEFR** + 剑桥 English Profile（Grammar/Vocabulary Profile 含学习者使用频率） | **作标尺**，跨目标通用；频率标注作排序依据 | ✅ 采用 |
| 3 | 大规模真实语料（GitHub issue/PR review、Stack Overflow、MDN 文档） | 计算机域"该学什么"由频率 + 覆盖度算出，附出处 | v2 才做管道 |
| 4 | 教材/教辅 | 仅交叉验证，不照抄 | 参考 |
| 0 | **模型记忆** | 不算证据。产出若无 `source`，一律标为推测并在 UI 上区分 | 严格限制 |

### 6.2 v1 的内容来源

不建语料管道（过度工程）。手工整理一份**带出处的计算机职场英语高频句式表**作为首个内容包：

- 规格：约 150 条，每条含 `句式 / 中文场景 / 出处 / CEFR 档 / 常见错法`
- 出处示例：MDN 文档片段、真实 PR 评论风格、Stack Overflow 常见表达
- 覆盖场景：站会汇报、code review 回复、写 issue、同事闲聊、技术讨论打断与澄清、请假协调
- 与 CEFR 语法点对齐，作为 `units` 的初始集合

考试类目标在 v1 走降级路径：用 CEFR 通用路径 + 明确告知"未内置该考试精确考纲"。**不假装精确。**

---

## 7. 档案（"了解用户"怎么落地）

**不是把聊天记录全塞给模型。** 每次调用只喂一份结构化摘要，控制在 2000 token 内：

```
档案 = 目标 + 期限 + 验收标准
     + CEFR 三档（自评 / 实测 / 当前）
     + 每日预算与实际完成率（近 7 天）
     + 错题画像 Top 8（tag + 次数）
     + 已掌握 / 卡住的单元
     + 最近 3 次结算记录（有没有连续偷懒）
```

生成时机：
- **每日结算后**增量更新计数
- **每周一次**由 LLM 重写为一段自述（滚动摘要），旧版本留档
- 摘要内容必须只来自 `attempts` 与 `sessions` 的结构化数据，不由模型自由发挥

---

## 8. 教学与作业

### 8.1 教学：骨架固定，LLM 只填空

**绝不让模型每天自由发挥课程**——那会难度漂移、内容重复、无进度感。

一次会话（按每日预算裁剪）：

| 阶段 | 内容 | 时长 |
|---|---|---|
| 复习 | SRS 到期卡片 8–12 张 | 5 min |
| 教学 | 1 个场景 + 3–5 个高频句式：讲解 / 例句 / 错误示范 | 10–20 min |
| 作业 | 5–8 题 | 10 min |
| 结算 | 事实 + 评价 | 1 min |

教学单位是**整句输出**，不是单词表。计算机英语的瓶颈不是词汇量（`deploy`、`blocker` 谁都认识），是**拼不出地道句子**。

昨日学过的句式，今日作业必须复现一次（句法级间隔重复）。

### 8.2 判分策略

| 题型 | 判分方 | 理由 |
|---|---|---|
| 选择 / 填空 | **本地精确判** | 准、免费、即时 |
| 翻译 / 改写 / 情景回复 | **LLM 判** | 要给分 + 指出问题 + 给更地道说法，这才是价值 |
| 摸底题 | **一律本地或半客观题** | 判错一次整条路径全歪，且用户无从察觉 |

LLM 判分要求结构化输出（JSON）：`score` / `verdict` / `errorTags[]` / `feedback` / `refAnswer`。`errorTags` 打标后进 `errorStats`。

### 8.3 人设：损友（`personaLevel` 三档）

规则写进系统提示词，不可让模型自由发挥：

1. **刻薄对准行为，不对准人**——"这周三次都是临睡前敷衍我"，不是评价这个人
2. **强度与真实偷懒挂钩**——没偷懒不许骂，否则人设立马假
3. **底色是在乎**——完成时的夸要罕见、要真，比任何教练都值钱
4. **结算顺序固定**：先给事实（今天做了什么/没做什么）→ 再给评价
5. **长度上限 40 字**，损友话不多
6. **硬禁止**：人身、外貌、家庭、心理疾病、智力贬损。越界即失败
7. 连续 3 天未完成 → 降级为"认真担心"而不是加强攻击

---

## 9. 提醒（v1 方案 A：纯本地）

- App 内不做定时器
- 交付 `reminder/` 目录：
  - `lines.json`：顺友提醒台词库，按时段与连续未完成天数分档
  - `setup.md`：iOS 快捷指令配置步骤（个人自动化 → 指定时间 → 显示通知 / 创建提醒事项）
- 已知缺口：通知无法直达 PWA 内部状态，用户需手动切回 App
- **升级路径（v2）**：Cloudflare Worker + Web Push + Cron Triggers，约 20 行代码，到点直推锁屏。用一周后凭真实感受决定是否上

---

## 10. v1 范围（MVD）

### 10.1 做

| 模块 | 内容 |
|---|---|
| 基座 | PWA 脚手架、IndexedDB 数据层、HashRouter、设置页 |
| 建档 | 目标澄清 4 问（目标/期限/验收标准/每日预算）+ CEFR 自评 |
| 摸底 | 12–15 题客观题，自适应难度，输出档位 + 错题画像 + 证据列表 |
| 排课 | 图谱裁剪 + 第一周计划生成（带 `rationale`） |
| 今日闭环 | 复习 → 教学（流式）→ 作业 → 判分 → 结算 |
| 激励 | streak、欠账分钟数、损友三档人设 |
| 答疑 | 独立通道，可收藏成卡片 |
| 数据 | JSON 导出/导入、备份提醒 |
| 提醒 | 台词库 + 快捷指令配置文档 |

### 10.2 明确不做（v1 非目标）

- 多科目（除英语外任何科目）
- 口语 / 发音评分 / TTS
- 服务端推送、账号、云同步
- 标准化考试考纲数据（仅留接口）
- 语料抓取管道
- 社交、排行榜、分享
- 多语言界面
- 深色/浅色主题切换（先只做一套）

### 10.3 验收标准

- [ ] iPhone 添加到主屏幕后独立运行，冷启动首屏 < 1.5s
- [ ] 建档 → 摸底 → 周计划 → 今日闭环，全程无死路
- [ ] 断网时：已缓存讲义可读、作答可记录；联网后补判分
- [ ] 导出 JSON 后清空数据、再导入，能完整还原
- [ ] LLM 不可用时（key 错/欠费）有明确降级提示，不白屏
- [ ] 连续 7 天真实使用，完成率与错题变化可查

---

## 11. 里程碑

| 里程碑 | 内容 | 预估 |
|---|---|---|
| **M0 技术探针** ✅ | 验掉 CORS / 思考模式 / iOS SSE；PWA 安装到主屏；IndexedDB 持久化；屏幕尺寸适配 | 0.5 天（已完成：CORS 与协议在本机验证；真机验收由自检页承担） |
| **M1 基座** ✅ | 脚手架、Dexie schema、路由外壳、设置页、导出导入 | 1 天（已完成） |
| **M2 建档与排课** ✅ | 目标澄清、摸底、错题画像、图谱裁剪、周计划、句式表内容包 | 1.5 天（已完成：18 单元 / 66 句式；排课改为确定性算法，不调模型） |
| **M3 今日闭环** ✅ | 复习 / 教学 / 作业 / 判分 / 结算，全流程串通 | 2 天（已完成：SRS + 流式教学 + 混合判分 + 人设结算） |
| **M4 人格与激励** | 损友人设、streak、欠账、结算文案 | 0.5 天 |
| **M5 答疑与备份** | 答疑通道、卡片收藏、备份提醒 | 0.5 天 |
| **M6 部署上线** | Cloudflare Pages、提醒配置、首周实跑 | 0.5 天 |

预计 v1 可用：**6–7 个工作日**。

**M0 是硬门槛**：CORS 若不通，加 Cloudflare Worker 代理（约 20 行），整体不变。

---

## 12. 风险

| 风险 | 影响 | 应对 |
|---|---|---|
| ~~DeepSeek 浏览器直连 CORS 不通~~ | ~~高~~ | **M0 已验证通过，风险关闭**。仍保留 `src/lib/llm/client.ts` 作为唯一出口，以备将来变动 |
| iOS 清空存储导致记录丢失 | 高 | 启动时检查 `lastBackupAt`，超 7 天强提示导出 |
| LLM 判分不稳定，错题画像被污染 | 中 | 判分用低温度 + JSON 结构约束；关键标签允许用户手动纠正 |
| 每日内容量估算不准，20 分钟做不完 | 中 | 教学与作业按 `estMinutes` 动态裁剪，超时降级为"今日只做复习 + 1 个句式" |
| 自己坚持不下来（产品最大风险） | 高 | 损友人设 + 欠账机制 + 结算必须在当日打开 App 才发生；不追求完美课程，追求低摩擦 |
| 内容包质量不足，学了不地道 | 中 | 每条必须带出处；无出处的内容在 UI 上明确标注为推测 |

---

## 13. 开工前需确认的 3 个参数

这 3 项都可以在 App 内做成设置项，**不阻塞开工**，但会影响 M2 的内容设计：

| 参数 | 为什么重要 | 默认假设（若无回复） |
|---|---|---|
| 当前水平 | 决定摸底起点与第一周难度 | 摸底自动测，默认 A2–B1 起步 |
| 每天可投入时长 | 15 与 45 分钟是两个产品 | 25 分钟 |
| 要不要口语/听力 | 决定是否接 DeepSeek TTS/ASR | **v1 不做，排 v2** |

---

## 14. 非目标提醒

这个项目最大的失败模式不是技术问题，是**功能膨胀**：答疑变成聊天框、课程变成无限生成、监督变成复杂 gamification。v1 的唯一目标是在 iPhone 主屏上活过**连续 30 天**。任何不能提高"第 30 天还在用"概率的功能，一律进 v2。
