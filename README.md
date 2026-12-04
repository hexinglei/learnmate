# LearnMate / 损友英语

只给自己用的 iOS PWA 学习助手，支持多科目并行。当前进度：**M3 完成 + 数据模型 v2（多学习线 / 队列游标 / 科目抽象）**。

完整设计见 [PLAN.md](./PLAN.md)。这里只写怎么跑。

## 开发

```bash
pnpm install
pnpm dev          # 本地开发，绑定 0.0.0.0
pnpm build        # 类型检查 + 生产构建，产物在 dist/
pnpm preview      # 预览生产构建
pnpm verify       # 纯逻辑回归：内容包 / 排课不变量 / 题库 / 判档
pnpm icons        # 重新生成 PWA 图标（需要 Python + Pillow）
```

> `pnpm verify` 不需要浏览器。它用 rolldown 把被测模块打成一个 CJS 再交给 node 跑断言。
> 每加一个里程碑都应该往 `scripts/verify.ts` 补断言——M2 就是靠它抓出排课超预算的。

## M2 已实现

| 环节 | 在哪 | 说明 |
|---|---|---|
| 建档 | `#/setup` | 4 步：目标类型 + 一句话目标 / 期限 + 验收标准 / 每日时长 / 自评档位 |
| 摸底 | `#/assess` | 三段自适应（A2→B1→B2），全客观四选一，本地判分；也可跳过用自评 |
| 错题画像 | `#/` | 摸底错题的 `tags` 聚合进 `errorStats`，按次数倒序展示 |
| 排课 | `#/plan` | 确定性算法：CEFR 裁剪 → DAG 拓扑 → 按每日预算打包 7 天 |

**内容包**：18 个单元 / 66 条句式（`src/content/units.ts`），12 个职场与计算机语境场景 + 6 个 CEFR 语法点。

### 关于内容出处（必须说清）

每条句式给的是**语境出处类型**（如「工程语境高频表达（人工汇编）」），
**没有具体 URL**——我不愿意编造没核实过的链接，那比没有出处更糟。
PLAN.md §6.1 第三级说的「真实语料 + 覆盖率统计」是 v2 的事，届时会换成带具体出处、可统计覆盖率的句式。

## M3 已实现：今日闭环

`#/lesson`，一条串到底：**复习 → 教学（流式）→ 作业 → 判分 → 结算**

| 阶段 | 做什么 | 判分方 |
|---|---|---|
| 复习 | SRS 到期卡片，三档评分（忘了 / 想起来了 / 太简单），SM-2 简化调度 | 本地 |
| 教学 | 按当日单元流式生成 Markdown 讲义，按单元+日期缓存，中途退出可续 | 模型 |
| 作业 | 5–8 题，`choice` / `fill` | **本地精确判** |
| 作业 | `translate` / `rewrite` / `reply` | **模型判**（给分 + 差在哪 + 更地道的说法 + errorTags） |
| 结算 | 正确率、streak、欠账写入 `ledger`，损友台词 | 模型生成，失败走本地兜底 |

**人设硬约束**写在 `src/lib/llm/prompts.ts`，不让模型自由发挥：

1. 刻薄只对准行为，不对准人
2. 没偷懒时不许骂（人设的可信度全靠这条）
3. 结算先给事实再给评价
4. 每次不超过 40 字
5. 禁止人身、外貌、家庭、智力、心理健康攻击
6. 连续三天未完成 → 改成认真的担心，而不是加强攻击

**性能**：教学页带 `react-markdown`，已用 `React.lazy` 拆成独立 chunk。首屏 138 KB gzip，教学页按需再取 56 KB。

## 数据模型 v2：多条学习线 + 队列游标

M3 之前的排期是「计划生成 7 天 → 每天一个 Session，id 是 `${日期}-teach`」。这个模型有两个硬伤：一天只能有一条线；「提前学下一天」要专门做逻辑。

v2 换成了**队列 + 游标**：

```
Track（学习线）      一条线 = 一个科目 + 一套目标，可并行多条
    ├ Plan           该线「尚未完成的单元」有序队列
    ├ UnitProgress   哪些单元已完成（游标的唯一依据）
    ├ Card           卡片带 trackId
    └ StudyLog       只记录「发生了什么」，不决定「该学什么」
```

**关键性质**：「今天的任务」= 从队列头取一批，凑满每日预算。学完把单元标 done、写 StudyLog、队列自然前移。

所以 **「提前学下一天」不需要任何额外功能**——它和正常学走的是同一段代码（`pickBatch`），只是你再点一次「继续下一批」。这就是为什么值得为它换掉日期模型。

**科目抽象** `src/subjects/`：

| 文件 | 作用 |
|---|---|
| `types.ts` | `SubjectPack` / `UnitSeed` / `ItemSeed`，以及通用的摸底题库生成与判档 |
| `english/index.ts` | 英语包：把旧内容包适配成通用 `Item`（`zh→prompt`, `en→answer`） |
| `ai-eval/units.ts` | AI 评测包：18 个单元，从 `doc/AI测评.docx` 抽取 |

加一门新课 = 写一个 pack 文件 + 在 `subjects/index.ts` 注册。判分分工、预算打包、SRS、错题画像全部继承。

**档位与科目解耦**：英语用 CEFR（A2/B1/B2），AI 评测用 L0–L3，都只是 `levels: { id, label, rank }[]`，排课只认 `rank`。

## M0 验收

M0 要确认四件事：**独立运行 / 存储持久化 / Key 有效 / 流式可用**。
App 内置了自检页（`#/check`），全部检查都在真机上跑，结果可一键复制成报告。

### 第一步：先验两个硬门槛（不需要 HTTPS）

CORS 与流式可以在局域网 HTTP 下就验掉，因为它们只依赖 `fetch`，不依赖安全上下文。

1. `pnpm preview`，记下输出里的 `Network` 地址（本机当前是 `http://192.168.18.173:4173`）
2. iPhone 与电脑连同一个 Wi-Fi，Safari 打开该地址
3. 进入「自检」→ 先在「我的」填上 DeepSeek API Key → 点「测 CORS」「测流式」

**判读标准**

| 项目 | 通过 | 失败含义 |
|---|---|---|
| CORS + Key 有效性 | 通过，能看到模型回 `OK` | `cors` = 浏览器直连被拦，需要改走 Worker 代理；`auth` = Key 错或欠费 |
| SSE 流式 | 首字延迟 < 4s 且分片数 > 1 | 分片数为 1 说明被缓冲成整块了，流式体验会退化 |
| 思考模式延迟 | 两组数值有差异 | 若几乎无差异，说明 `thinking` 参数没生效 |

> 本机已用 Python 直连验证过：DeepSeek 的预检返回回显 Origin 的 CORS 头，**理论上可直连**。
> 真机再验一次是为了排除 iOS Safari 的差异。

### 第二步：部署（必须 HTTPS）

iOS 只在 HTTPS 下才允许「添加到主屏幕」成为独立 App，也只有独立模式下才谈得上 SW 与存储持久化。
**局域网 HTTP 地址装不成 PWA**，这一步绕不开。

#### 路线 A：直接上传（推荐，最省事）

不需要 Git 仓库、不需要连仓库，本地构建完把 `dist/` 传上去即可：

```bash
pnpm dlx wrangler login      # 只做一次，会弹浏览器授权
pnpm deploy                  # = pnpm build + wrangler pages deploy dist
```

首次部署会创建名为 `learnmate` 的 Pages 项目，输出类似：

```
✨ Deployment complete! Take a peek over at https://learnmate.pages.dev
```

之后每次改完代码，重新 `pnpm deploy` 就会覆盖更新。

> `wrangler` 刻意**没有**放进项目依赖：它体积大、需要 postinstall 落平台二进制，
> 只在部署时用一次，用 `pnpm dlx` 临时拉取更干净。

#### 路线 B：GitHub 仓库 + Pages Git 集成（改动即自动部署）

一次配好之后，`git push` 就自动构建发布，不用再在本机跑部署命令。

1. 在 GitHub 建一个**私有**空仓库，例如 `learnmate`
2. 本地关联并推送：

   ```bash
   git remote add origin https://github.com/<你的用户名>/learnmate.git
   git push -u origin main
   ```

3. Cloudflare Dashboard → Workers & Pages → Create → Pages → **Connect to Git**
4. 选中该仓库，构建配置：

   | 项 | 值 |
   |---|---|
   | Framework preset | None |
   | Build command | `pnpm build` |
   | Build output directory | `dist` |
   | 环境变量 `NODE_VERSION` | `22` |

**为什么构建命令是 `pnpm build` 而不是 `build:check`**：`build` 只跑 `vite build`，
不跑 `tsc`。类型检查依赖 `@typescript/typescript-win32-x64`（标了 `os: win32`），
在 Linux 构建机上会被跳过——把类型检查留在本地（`pnpm build:check` / `pnpm typecheck`）
能避免 CI 在这上面翻车。

#### 部署后：装到 iPhone 主屏幕

1. iPhone Safari 打开 `https://learnmate.pages.dev`
2. 分享 → **添加到主屏幕**
3. **从主屏幕图标打开**（不是从 Safari 标签）
4. 进「自检」，确认：
   - 运行形态 → 独立运行 **是**
   - Service Worker → 注册数 **≥ 1**
   - 存储持久化 → 看到配额与已用
   - IndexedDB 往返 → 通过

任一项不过，把「复制完整报告」的内容贴回来。

### 第三步：验离线

首屏加载过一次后，开飞行模式，从主屏幕冷启动 App，应该能打开外壳（不强求内容可用）。

## 已知取舍（与 PLAN.md 的偏差）

| PLAN 原定 | 实际 | 原因 |
|---|---|---|
| `vite-plugin-pwa`（Workbox） | 手写 `public/sw.js` | vite-plugin-pwa 2.0 的 Workbox 依赖树在本机 pnpm 环境中解析出错（`path-scurry` 要 `lru-cache@11`，被提升成 `@5`）。我们只需要「缓存同源静态资源、永不碰 API」，手写 60 行更可控、更好调试 |
| Tailwind CSS | 手写 CSS（`src/styles.css`） | 样式量小，且需要精确控制 iOS 安全区与 `font-size: 16px` 防缩放，手写更直接。后续若无必要不再引入 |
| TypeScript 5 | TypeScript 7.0.2 + 平台包放 `optionalDependencies` | 当前 `latest` 已是 TS 7（原生二进制），它按平台分包。放进 `optionalDependencies` 后：Windows 装上 win32 包，Linux 因 `os` 字段自动跳过并回落到自己的 linux 包——**这样 CI 和本机都能装**。放在 `devDependencies` 里会让 Linux 构建机在 install 阶段报平台不匹配 |
| — | `rolldown` 显式声明为 devDependency | Vite 8 用 rolldown 打包，pnpm 的软链接布局下 Node 的 ESM 解析到不了它 |
| — | **必须用 hoisted 布局**（见 `pnpm-workspace.yaml`） | pnpm 默认 isolated 布局下，Node 从 junction 路径向上只查 `node_modules` 根，不进 `.pnpm/node_modules`，Vite 8 的 `rolldown` / `picomatch` / `lightningcss` 全部 `ERR_MODULE_NOT_FOUND`。pnpm 11 不认 `.npmrc` 的 `node-linker`，只能写在 `pnpm-workspace.yaml` 里 |
| — | `.npmrc` 保持为空（只有注释） | 不要覆盖 registry：本机走的是可用的内网镜像，改成官方源反而可能装不上 |
| — | 排课**不调用模型**，用确定性算法 | 排课必须可复现、可测试、没 Key 也能用。LLM 只负责之后的解释文案，不负责决定顺序 |
| — | 每日时长档位改成 **20 / 30 / 45**，删掉原计划的 15 | 单个单元最小 11 分钟不可拆，15 分钟档必然超预算。与其悄悄给 25 分钟，不如不提供这个选项 |
| — | 摸底题从内容包就地生成，不手工出题 | 保证「教过的东西才会被考」，且干扰项都来自同一批真实句式 |

## 目录

```
public/          sw.js, manifest.webmanifest, 图标
scripts/         gen-icons.py, verify.ts, verify.mjs
src/
  content/
    units.ts     内容包：18 单元 / 66 句式，含 tags 与常见错法
  lib/
    db.ts        Dexie schema（11 张表已定好）
    env.ts       设备 / 存储 / SW 探测
    plan.ts      确定性排课（拓扑 + 预算打包）
    assess.ts    摸底题库生成 + 三段判档
    progress.ts  作答落库 + 错题画像聚合
    llm/client.ts  唯一的模型调用出口（含诊断探针）
  pages/
    Today.tsx    今日（任务清单；闭环在 M3）
    Setup.tsx    建档 4 步
    Assess.tsx   摸底
    Plan.tsx     第一周计划
    SelfCheck.tsx  技术自检
    Me.tsx       设置：Key、模型分工、导出导入
```
