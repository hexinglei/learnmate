import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  db,
  getProfile,
  getSettings,
  todayKey,
  type Attempt,
  type Card,
  type Profile,
  type QuestionType,
  type Settings,
} from '../lib/db'
import { UNIT_BY_ID, type UnitSeed } from '../content/units'
import { dueCards, ensureCards, gradeCard, type Grade } from '../lib/srs'
import { newId, recordAttempts, topErrorTags } from '../lib/progress'
import { LLMError, chatOnce, streamChat, type LLMConfig } from '../lib/llm/client'
import { parseJsonLoose } from '../lib/llm/parse'
import {
  HOMEWORK_SYSTEM,
  JUDGE_SYSTEM,
  TEACH_SYSTEM,
  homeworkUser,
  judgeUser,
  settleUser,
  teachUser,
  type SettleFacts,
} from '../lib/llm/prompts'

type Stage = 'loading' | 'empty' | 'nokey' | 'review' | 'teach' | 'homework' | 'settle' | 'done'

interface HwQuestion {
  id: string
  type: QuestionType
  prompt: string
  options?: string[]
  answerIndex?: number
  refAnswer?: string
  tags: string[]
}

interface HwResult {
  id: string
  verdict: 'ok' | 'partial' | 'bad'
  score: number
  feedback: string
  refAnswer?: string
  errorTags: string[]
}

const VERDICT_LABEL: Record<HwResult['verdict'], string> = {
  ok: '对',
  partial: '半对',
  bad: '错',
}

function prevDayKey(): string {
  const d = new Date()
  d.setDate(d.getDate() - 1)
  return todayKey(d)
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[.,!?;:'"’“”()\[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function fallbackLine(level: number, rate: number, streak: number): string {
  const pct = Math.round(rate * 100)
  const good = rate >= 0.8
  if (level === 0) {
    return good ? `今天完成了，正确率 ${pct}%，很稳。` : `完成了，正确率 ${pct}%，明天把错的再过一遍。`
  }
  if (level === 1) {
    return good ? `行吧，${pct}%，没给我丢人。连续 ${streak} 天了。` : `就这？${pct}%。错的我都记着了。`
  }
  return good ? `完成。保持。` : `正确率 ${pct}%，不合格，明天重做。`
}

export default function Lesson() {
  const nav = useNavigate()

  const [stage, setStage] = useState<Stage>('loading')
  const [profile, setProfile] = useState<Profile | null>(null)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [units, setUnits] = useState<UnitSeed[]>([])
  const [err, setErr] = useState('')

  const [queue, setQueue] = useState<Card[]>([])
  const [qIdx, setQIdx] = useState(0)
  const [revealed, setRevealed] = useState(false)

  const [teachIdx, setTeachIdx] = useState(0)
  const [teachText, setTeachText] = useState('')
  const [streaming, setStreaming] = useState(false)

  const [questions, setQuestions] = useState<HwQuestion[]>([])
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [results, setResults] = useState<Record<string, HwResult>>({})
  const [judging, setJudging] = useState(false)

  const [settleLine, setSettleLine] = useState('')
  const abortRef = useRef<AbortController | null>(null)

  const cfg = (s: Settings): LLMConfig => ({ apiBase: s.apiBase, apiKey: s.apiKey })

  /* ─────────── 教学 ─────────── */

  async function startTeach(unit: UnitSeed, p: Profile, s: Settings) {
    setStage('teach')
    setTeachText('')
    setErr('')
    const key = `lesson:${unit.id}:${todayKey()}`
    const cached = await db.kv.get(key)
    if (cached && typeof cached.value === 'string') {
      setTeachText(cached.value)
      return
    }

    const weak = (await topErrorTags(5)).map((e) => e.tag)
    setStreaming(true)
    const ctrl = new AbortController()
    abortRef.current = ctrl
    let acc = ''
    try {
      for await (const d of streamChat(
        cfg(s),
        [
          { role: 'system', content: TEACH_SYSTEM },
          { role: 'user', content: teachUser(unit, p, weak) },
        ],
        { model: s.teachModel, thinking: false, temperature: 0.6, maxTokens: 2400, signal: ctrl.signal },
      )) {
        acc += d.content
        setTeachText(acc)
      }
      if (acc.trim()) await db.kv.put({ key, value: acc })
    } catch (e) {
      setErr(e instanceof LLMError ? `${e.message}` : String(e))
    } finally {
      setStreaming(false)
      abortRef.current = null
    }
  }

  /* ─────────── 作业 ─────────── */

  async function genHomework(list: UnitSeed[], p: Profile, s: Settings) {
    setStage('homework')
    setErr('')
    setQuestions([])
    setAnswers({})
    setResults({})
    setJudging(true)
    try {
      const weak = (await topErrorTags(5)).map((e) => e.tag)
      const r = await chatOnce(
        cfg(s),
        [
          { role: 'system', content: HOMEWORK_SYSTEM },
          { role: 'user', content: homeworkUser(list, weak, 6) },
        ],
        { model: s.judgeModel, thinking: false, json: true, temperature: 0.3, maxTokens: 2600 },
      )
      const data = parseJsonLoose<{ questions: HwQuestion[] }>(r.content)
      if (!Array.isArray(data.questions) || data.questions.length === 0) {
        throw new Error('模型没有返回题目')
      }
      setQuestions(data.questions)
    } catch (e) {
      setErr(e instanceof LLMError ? e.message : e instanceof Error ? e.message : String(e))
    } finally {
      setJudging(false)
    }
  }

  async function submitHomework(list: UnitSeed[], p: Profile, s: Settings) {
    setErr('')
    setJudging(true)
    const local: Record<string, HwResult> = {}
    const open: HwQuestion[] = []

    for (const q of questions) {
      const raw = answers[q.id] ?? ''
      if (q.type === 'choice') {
        const picked = Number(raw)
        const ok = picked === q.answerIndex
        local[q.id] = {
          id: q.id,
          verdict: ok ? 'ok' : 'bad',
          score: ok ? 1 : 0,
          feedback: ok ? '正确' : `正确答案：${q.options?.[q.answerIndex ?? 0] ?? '—'}`,
          refAnswer: q.options?.[q.answerIndex ?? 0],
          errorTags: ok ? [] : q.tags,
        }
      } else if (q.type === 'fill') {
        const ok = normalize(raw) === normalize(q.refAnswer ?? '')
        local[q.id] = {
          id: q.id,
          verdict: ok ? 'ok' : 'bad',
          score: ok ? 1 : 0,
          feedback: ok ? '正确' : `参考答案：${q.refAnswer ?? '—'}`,
          refAnswer: q.refAnswer,
          errorTags: ok ? [] : q.tags,
        }
      } else {
        open.push(q)
      }
    }

    if (open.length > 0) {
      try {
        const tags = [...new Set(open.flatMap((q) => q.tags))]
        const r = await chatOnce(
          cfg(s),
          [
            { role: 'system', content: JUDGE_SYSTEM },
            {
              role: 'user',
              content: judgeUser(
                open.map((q) => ({
                  id: q.id,
                  type: q.type,
                  prompt: q.prompt,
                  answer: answers[q.id] ?? '',
                  refAnswer: q.refAnswer,
                })),
                tags,
              ),
            },
          ],
          { model: s.judgeModel, thinking: false, json: true, temperature: 0, maxTokens: 2000 },
        )
        const data = parseJsonLoose<{ results: HwResult[] }>(r.content)
        for (const item of data.results ?? []) {
          if (!item?.id) continue
          local[item.id] = {
            id: item.id,
            verdict: item.verdict ?? 'partial',
            score: typeof item.score === 'number' ? item.score : 0.5,
            feedback: item.feedback ?? '',
            refAnswer: item.refAnswer,
            errorTags: Array.isArray(item.errorTags) ? item.errorTags.slice(0, 2) : [],
          }
        }
      } catch (e) {
        setErr(e instanceof LLMError ? e.message : e instanceof Error ? e.message : String(e))
      }
    }

    setResults(local)
    setJudging(false)

    // 落库：作答 + 错题画像
    const date = todayKey()
    const attempts: Attempt[] = questions.map((q) => {
      const r = local[q.id]
      return {
        id: newId('a'),
        date,
        unitId: list[0]?.id ?? 'unknown',
        type: q.type,
        prompt: q.prompt,
        answer: answers[q.id] ?? '',
        score: r?.score ?? 0,
        verdict: r?.verdict ?? 'bad',
        errorTags: r?.errorTags ?? q.tags,
        feedback: r?.feedback,
        refAnswer: r?.refAnswer ?? q.refAnswer,
      }
    })
    await recordAttempts(attempts)

    await doSettle(list, local, p, s)
  }

  /* ─────────── 结算 ─────────── */

  async function doSettle(
    list: UnitSeed[],
    judged: Record<string, HwResult>,
    p: Profile,
    s: Settings,
  ) {
    const vals = Object.values(judged)
    const correctRate =
      vals.length > 0 ? vals.reduce((a, b) => a + b.score, 0) / vals.length : 0

    const today = todayKey()
    const prev = await db.ledger.get(prevDayKey())
    const missed = prev ? prev.status !== 'done' : false
    const baseStreak = prev?.status === 'done' ? prev.streak : 0
    const streak = baseStreak + 1
    const debtMinutes = Math.max(
      0,
      (prev?.debtMinutes ?? 0) + (missed ? p.dailyMinutes : 0),
    )

    await db.ledger.put({ date: today, status: 'done', debtMinutes, streak })
    const sid = `${today}-teach`
    const session = await db.sessions.get(sid)
    if (session) await db.sessions.put({ ...session, status: 'done' })

    setSettleLine(fallbackLine(p.personaLevel, correctRate, streak))
    setStage('settle')

    const facts: SettleFacts = {
      doneUnits: list.length,
      totalUnits: list.length,
      correctRate,
      streak,
      debtMinutes,
      missedYesterday: missed,
    }

    try {
      const r = await chatOnce(
        cfg(s),
        [
          { role: 'system', content: '你只说一句话，不要任何前缀。' },
          { role: 'user', content: settleUser(facts, p) },
        ],
        { model: s.teachModel, thinking: false, temperature: 0.9, maxTokens: 120 },
      )
      const line = r.content.trim().replace(/^["'「]|["'」]$/g, '')
      if (line) setSettleLine(line)
    } catch {
      /* 保留本地兜底文案 */
    }
  }

  /* ─────────── 初始化 ─────────── */

  useEffect(() => {
    void (async () => {
      const p = await getProfile()
      if (!p) {
        nav('/', { replace: true })
        return
      }
      if (!p.cefrMeasured) {
        nav('/assess', { replace: true })
        return
      }
      setProfile(p)
      const s = await getSettings()
      setSettings(s)

      if (!s.apiKey) {
        setStage('nokey')
        return
      }

      const session = await db.sessions.get(`${todayKey()}-teach`)
      if (!session || session.unitIds.length === 0) {
        setStage('empty')
        return
      }

      const list = session.unitIds
        .map((id) => UNIT_BY_ID.get(id))
        .filter((u): u is UnitSeed => Boolean(u))
      setUnits(list)
      await ensureCards(session.unitIds)

      const due = await dueCards(Date.now(), 12)
      if (due.length > 0) {
        setQueue(due)
        setStage('review')
      } else if (list.length > 0) {
        await startTeach(list[0], p, s)
      } else {
        setStage('empty')
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nav])

  /* ─────────── 渲染 ─────────── */

  if (stage === 'loading') {
    return (
      <main className="screen">
        <div className="topbar">
          <h1>今日课</h1>
        </div>
        <p className="hint">准备中…</p>
      </main>
    )
  }

  if (stage === 'nokey') {
    return (
      <main className="screen">
        <div className="topbar">
          <h1>今日课</h1>
        </div>
        <section className="card">
          <h2>需要 API Key</h2>
          <p style={{ marginBottom: 12 }}>教学和判分要调用模型，先去「我的」填上 DeepSeek Key。</p>
          <Link to="/me" className="btn block" style={{ textDecoration: 'none' }}>
            去设置
          </Link>
        </section>
      </main>
    )
  }

  if (stage === 'empty') {
    return (
      <main className="screen">
        <div className="topbar">
          <h1>今日课</h1>
        </div>
        <section className="card">
          <h2>今天没有安排</h2>
          <p>去「计划」看看本周，或者重建档换个节奏。</p>
        </section>
        <div className="row" style={{ marginTop: 8 }}>
          <Link to="/plan" className="btn ghost" style={{ textDecoration: 'none' }}>
            看计划
          </Link>
          <Link to="/" className="btn ghost" style={{ textDecoration: 'none' }}>
            回今日
          </Link>
        </div>
      </main>
    )
  }

  if (stage === 'review') {
    const card = queue[qIdx]
    if (!card) {
      return (
        <main className="screen">
          <p className="hint">复习完成。</p>
        </main>
      )
    }
    const onGrade = async (g: Grade) => {
      await gradeCard(card.id, g)
      setRevealed(false)
      if (qIdx + 1 >= queue.length) {
        if (profile && settings && units.length > 0) {
          await startTeach(units[0], profile, settings)
        }
      } else {
        setQIdx(qIdx + 1)
      }
    }

    return (
      <main className="screen">
        <div className="topbar">
          <h1>复习</h1>
          <span className="sub">
            {qIdx + 1}/{queue.length}
          </span>
        </div>
        <div className="bar" style={{ marginBottom: 18 }}>
          <i style={{ width: `${((qIdx + 1) / queue.length) * 100}%` }} />
        </div>

        <section className="card">
          <p className="hint" style={{ marginBottom: 10 }}>
            把这句话说成英文
          </p>
          <p style={{ fontSize: 18, lineHeight: 1.5 }}>{card.front}</p>
          {revealed && (
            <>
              <p className="reveal">{card.back}</p>
              {card.note && <p className="hint" style={{ marginTop: 8 }}>{card.note}</p>}
            </>
          )}
        </section>

        {!revealed ? (
          <button className="btn block" onClick={() => setRevealed(true)}>
            显示答案
          </button>
        ) : (
          <div className="row">
            <button className="btn ghost" onClick={() => void onGrade('again')}>
              忘了
            </button>
            <button className="btn ghost" onClick={() => void onGrade('good')}>
              想起来了
            </button>
            <button className="btn ghost" onClick={() => void onGrade('easy')}>
              太简单
            </button>
          </div>
        )}
      </main>
    )
  }

  if (stage === 'teach') {
    const unit = units[teachIdx]
    const next = () => {
      if (!profile || !settings) return
      const ni = teachIdx + 1
      if (ni < units.length) {
        setTeachIdx(ni)
        void startTeach(units[ni], profile, settings)
      } else {
        void genHomework(units, profile, settings)
      }
    }

    return (
      <main className="screen">
        <div className="topbar">
          <h1>教学</h1>
          <span className="sub">
            {teachIdx + 1}/{units.length}
          </span>
        </div>

        {unit && (
          <section className="card">
            <h2>{unit.title}</h2>
            <p className="hint">
              {unit.domain === 'grammar' ? '语法' : '场景'} · CEFR {unit.cefr} · 约 {unit.estMinutes} 分钟
            </p>
          </section>
        )}

        {err && (
          <section className="card">
            <h2>出错了</h2>
            <pre className="raw">{err}</pre>
            <div style={{ marginTop: 10 }}>
              <button
                className="btn ghost block"
                onClick={() => {
                  if (unit && profile && settings) void startTeach(unit, profile, settings)
                }}
              >
                重试
              </button>
            </div>
          </section>
        )}

        {teachText && (
          <section className="card">
            <div className="markdown">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{teachText}</ReactMarkdown>
            </div>
          </section>
        )}

        {streaming && <p className="hint">正在写…</p>}

        {!streaming && !err && (
          <button className="btn block" onClick={next} style={{ marginTop: 8 }}>
            {teachIdx + 1 < units.length ? '下一单元' : '出作业'}
          </button>
        )}
      </main>
    )
  }

  if (stage === 'homework') {
    const allAnswered =
      questions.length > 0 && questions.every((q) => (answers[q.id] ?? '').trim() !== '')
    const judgedCount = Object.keys(results).length

    return (
      <main className="screen">
        <div className="topbar">
          <h1>作业</h1>
          <span className="sub">
            {judgedCount > 0 ? '已判分' : `${questions.length || '—'} 题`}
          </span>
        </div>

        {judging && <p className="hint">正在出题 / 判分…</p>}

        {err && (
          <section className="card">
            <h2>出错了</h2>
            <pre className="raw">{err}</pre>
            <div style={{ marginTop: 10 }}>
              <button
                className="btn ghost block"
                onClick={() => {
                  if (profile && settings) void genHomework(units, profile, settings)
                }}
              >
                重新出题
              </button>
            </div>
          </section>
        )}

        {questions.map((q, i) => {
          const r = results[q.id]
          return (
            <section className="card" key={q.id}>
              <h2>
                第 {i + 1} 题
                {r && (
                  <span className={`badge ${r.verdict === 'ok' ? 'ok' : r.verdict === 'partial' ? 'warn' : 'bad'}`}>
                    {VERDICT_LABEL[r.verdict]}
                  </span>
                )}
              </h2>
              <p style={{ color: 'var(--fg)', marginBottom: 10 }}>{q.prompt}</p>

              {q.type === 'choice' && q.options ? (
                <div>
                  {q.options.map((opt, oi) => {
                    const picked = answers[q.id] === String(oi)
                    const isAnswer = r && oi === q.answerIndex
                    return (
                      <button
                        key={opt}
                        className={`option ${picked ? 'on' : ''}`}
                        disabled={judgedCount > 0}
                        onClick={() => setAnswers({ ...answers, [q.id]: String(oi) })}
                        style={
                          isAnswer
                            ? { borderColor: 'var(--accent-dim)' }
                            : undefined
                        }
                      >
                        <span className="opt-title" style={{ fontFamily: 'ui-monospace, monospace' }}>
                          {opt}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <textarea
                  rows={2}
                  placeholder="写下你的答案"
                  value={answers[q.id] ?? ''}
                  disabled={judgedCount > 0}
                  onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                />
              )}

              {r && (
                <p className="hint" style={{ marginTop: 10 }}>
                  {r.feedback}
                  {r.refAnswer && r.verdict !== 'ok' ? ` · 参考：${r.refAnswer}` : ''}
                </p>
              )}
            </section>
          )
        })}

        {questions.length > 0 && judgedCount === 0 && (
          <button
            className="btn block"
            disabled={!allAnswered || judging}
            onClick={() => {
              if (profile && settings) void submitHomework(units, profile, settings)
            }}
          >
            {allAnswered ? '提交判分' : '还有题没答'}
          </button>
        )}

        {judgedCount > 0 && (
          <button className="btn block" onClick={() => setStage('settle')}>
            看结算
          </button>
        )}
      </main>
    )
  }

  return (
    <main className="screen">
      <div className="topbar">
        <h1>结算</h1>
        <span className="sub">完成</span>
      </div>

      <section className="card">
        <p style={{ fontSize: 18, lineHeight: 1.6, color: 'var(--fg)' }}>
          {settleLine || '…'}
        </p>
      </section>

      <section className="card">
        <h2>今天</h2>
        <p>
          完成 {units.length} 个单元 ·
          {Object.values(results).length > 0
            ? ` 正确率 ${Math.round(
                (Object.values(results).reduce((a, b) => a + b.score, 0) /
                  Object.values(results).length) *
                  100,
              )}%`
            : ' 未判分'}
        </p>
      </section>

      <div className="row">
        <Link to="/" className="btn" style={{ textDecoration: 'none' }}>
          回今日
        </Link>
        <Link to="/plan" className="btn ghost" style={{ textDecoration: 'none' }}>
          看计划
        </Link>
      </div>
    </main>
  )
}
