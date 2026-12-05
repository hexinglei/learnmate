import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  db,
  getSettings,
  getTrack,
  newId,
  todayKey,
  type Attempt,
  type Card,
  type QuestionType,
  type Settings,
  type Track,
} from '../lib/db'
import { batchForTrack, logStudy, markUnitsDone, type TrackBatch } from '../lib/daily'
import { dueCards, ensureCards, gradeCard, type Grade } from '../lib/srs'
import { recordAttempts, topErrorTags } from '../lib/progress'
import { LLMError, chatOnce, streamChat, type LLMConfig } from '../lib/llm/client'
import { parseJsonLoose } from '../lib/llm/parse'
import type { PromptContext, SubjectPack, UnitSeed } from '../subjects/types'

type Stage = 'loading' | 'empty' | 'nokey' | 'review' | 'teach' | 'homework' | 'settle'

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
  return good ? '完成。保持。' : `正确率 ${pct}%，不合格，明天重做。`
}

export default function Lesson() {
  const { trackId = '' } = useParams()
  const nav = useNavigate()

  const [track, setTrack] = useState<Track | null>(null)
  const [pack, setPack] = useState<SubjectPack | null>(null)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [batch, setBatch] = useState<TrackBatch | null>(null)
  const [stage, setStage] = useState<Stage>('loading')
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
  const [rate, setRate] = useState(0)
  const [busy, setBusy] = useState(false)
  const abortRef = useRef<AbortController | null>(null)

  const cfg = (s: Settings): LLMConfig => ({ apiBase: s.apiBase, apiKey: s.apiKey })

  const ctxOf = (t: Track, weak: string[]): PromptContext => ({
    goalText: t.goalText,
    dailyMinutes: t.dailyMinutes,
    level: t.levelMeasured ?? '',
    weakTags: weak,
    personaLevel: t.personaLevel,
  })

  async function startTeach(t: Track, p: SubjectPack, s: Settings, unit: UnitSeed) {
    setStage('teach')
    setTeachText('')
    setErr('')
    const key = `lesson:${t.id}:${unit.id}:${todayKey()}`
    const cached = await db.kv.get(key)
    if (cached && typeof cached.value === 'string') {
      setTeachText(cached.value)
      return
    }

    const weak = (await topErrorTags(t.id, 5)).map((e) => e.tag)
    setStreaming(true)
    const ctrl = new AbortController()
    abortRef.current = ctrl
    let acc = ''
    try {
      for await (const d of streamChat(
        cfg(s),
        [
          { role: 'system', content: p.prompts.teachSystem },
          { role: 'user', content: p.prompts.teachUser(unit, ctxOf(t, weak)) },
        ],
        {
          model: s.teachModel,
          thinking: false,
          temperature: 0.6,
          maxTokens: 2400,
          signal: ctrl.signal,
        },
      )) {
        acc += d.content
        setTeachText(acc)
      }
      if (acc.trim()) await db.kv.put({ key, value: acc })
    } catch (e) {
      setErr(e instanceof LLMError ? e.message : String(e))
    } finally {
      setStreaming(false)
      abortRef.current = null
    }
  }

  async function genHomework(t: Track, p: SubjectPack, s: Settings, units: UnitSeed[]) {
    setStage('homework')
    setErr('')
    setQuestions([])
    setAnswers({})
    setResults({})
    setJudging(true)
    try {
      const weak = (await topErrorTags(t.id, 5)).map((e) => e.tag)
      const r = await chatOnce(
        cfg(s),
        [
          { role: 'system', content: p.prompts.homeworkSystem },
          { role: 'user', content: p.prompts.homeworkUser(units, ctxOf(t, weak), 6) },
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

  async function submitHomework(t: Track, p: SubjectPack, s: Settings, units: UnitSeed[]) {
    setErr('')
    setJudging(true)
    const local: Record<string, HwResult> = {}
    const open: HwQuestion[] = []

    for (const q of questions) {
      const raw = answers[q.id] ?? ''
      if (q.type === 'choice') {
        const ok = Number(raw) === q.answerIndex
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
            { role: 'system', content: p.prompts.judgeSystem },
            {
              role: 'user',
              content: p.prompts.judgeUser(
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

    const attempts: Attempt[] = questions.map((q) => {
      const r = local[q.id]
      const raw = answers[q.id] ?? ''
      // choice 题存选项文本，复盘时不用再回头查选项表
      const chosen = q.type === 'choice' ? (q.options?.[Number(raw)] ?? raw) : raw
      // 尽量把题目归到实际单元：按 tags 命中反查
      const unit = units.find((u) => u.items.some((it) => q.tags.some((t) => it.tags.includes(t))))
      return {
        id: newId('a'),
        trackId: t.id,
        date: todayKey(),
        unitId: unit?.id ?? units[0]?.id ?? 'unknown',
        type: q.type,
        prompt: q.prompt,
        answer: chosen,
        score: r?.score ?? 0,
        verdict: r?.verdict ?? 'bad',
        errorTags: r?.errorTags ?? q.tags,
        feedback: r?.feedback,
        refAnswer: r?.refAnswer ?? q.refAnswer,
        createdAt: Date.now(),
      }
    })
    await recordAttempts(attempts)
    await settle(t, p, s, units, local)
  }

  async function settle(
    t: Track,
    p: SubjectPack,
    s: Settings,
    units: UnitSeed[],
    judged: Record<string, HwResult>,
  ) {
    const vals = Object.values(judged)
    const correctRate = vals.length > 0 ? vals.reduce((a, b) => a + b.score, 0) / vals.length : 0

    const spent = units.reduce((sum, u) => sum + u.estMinutes, 0)
    await markUnitsDone(
      t.id,
      units.map((u) => u.id),
      spent,
    )
    await logStudy({ track: t, unitIds: units.map((u) => u.id), minutes: spent, correctRate })

    const fresh = await batchForTrack(t)
    if (fresh) setBatch(fresh)

    const streak = fresh?.streak ?? 0
    setRate(correctRate)
    setSettleLine(fallbackLine(t.personaLevel, correctRate, streak))
    setStage('settle')

    try {
      const r = await chatOnce(
        cfg(s),
        [
          { role: 'system', content: '你只说一句话，不要任何前缀。' },
          {
            role: 'user',
            content: p.prompts.settleUser(
              {
                doneUnits: units.length,
                correctRate,
                streak,
                debtMinutes: fresh?.debtMinutes ?? 0,
              },
              p.prompts.persona(t.personaLevel),
            ),
          },
        ],
        { model: s.teachModel, thinking: false, temperature: 0.9, maxTokens: 120 },
      )
      const line = r.content.trim().replace(/^["'「]|["'」]$/g, '')
      if (line) setSettleLine(line)
    } catch {
      /* 保留本地兜底 */
    }
  }

  async function startBatch(t: Track, p: SubjectPack, s: Settings) {
    setErr('')
    setQuestions([])
    setAnswers({})
    setResults({})
    setTeachIdx(0)
    setTeachText('')
    const b = await batchForTrack(t)
    setBatch(b)
    if (!b || b.units.length === 0) {
      setStage('empty')
      return
    }
    await ensureCards(
      t.id,
      b.units.map((u) => u.id),
      p,
    )
    const due = await dueCards(t.id, Date.now(), 12)
    if (due.length > 0) {
      setQueue(due)
      setQIdx(0)
      setRevealed(false)
      setStage('review')
    } else {
      void startTeach(t, p, s, b.units[0])
    }
  }

  useEffect(() => {
    void (async () => {
      const t = await getTrack(trackId)
      if (!t) {
        nav('/', { replace: true })
        return
      }
      setTrack(t)
      const { getSubject } = await import('../subjects')
      const p = getSubject(t.subjectId)
      if (!p) {
        nav('/', { replace: true })
        return
      }
      setPack(p)
      const s = await getSettings()
      setSettings(s)
      if (!s.apiKey) {
        setStage('nokey')
        return
      }
      if (!t.levelMeasured) {
        nav(`/assess/${t.id}`, { replace: true })
        return
      }
      await startBatch(t, p, s)
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackId])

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
          <h1>{pack?.name ?? '今日课'}</h1>
        </div>
        <section className="card">
          <h2>这条线学完了</h2>
          <p style={{ marginBottom: 12 }}>
            当前档位及以下的所有单元都已完成。可以看进度，或新建一条学习线。
          </p>
          <Link to="/setup" className="btn block" style={{ textDecoration: 'none' }}>
            新建学习线
          </Link>
        </section>
        <div className="row" style={{ marginTop: 8 }}>
          <Link
            to={`/plan/${track?.id ?? ''}`}
            className="btn ghost"
            style={{ textDecoration: 'none' }}
          >
            看进度
          </Link>
          <Link to="/" className="btn ghost" style={{ textDecoration: 'none' }}>
            回今日
          </Link>
        </div>
      </main>
    )
  }

  if (stage === 'review' && track && pack && settings) {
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
        if (batch && batch.units[0]) void startTeach(track, pack, settings, batch.units[0])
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
            先自己想，再翻答案
          </p>
          <p style={{ fontSize: 17, lineHeight: 1.55 }}>{card.front}</p>
          {revealed && (
            <>
              <p className="reveal">{card.back}</p>
              {card.note && (
                <p className="hint" style={{ marginTop: 8 }}>
                  {card.note}
                </p>
              )}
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

  if (stage === 'teach' && track && pack && settings && batch) {
    const unit = batch.units[teachIdx]
    const next = () => {
      const ni = teachIdx + 1
      if (ni < batch.units.length) {
        setTeachIdx(ni)
        void startTeach(track, pack, settings, batch.units[ni])
      } else {
        void genHomework(track, pack, settings, batch.units)
      }
    }
    return (
      <main className="screen">
        <div className="topbar">
          <h1>教学</h1>
          <span className="sub">
            {teachIdx + 1}/{batch.units.length}
          </span>
        </div>
        {unit && (
          <section className="card">
            <h2>{unit.title}</h2>
            <p className="hint">
              {unit.level} · 约 {unit.estMinutes} 分钟 · {unit.source.label}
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
                  if (unit) void startTeach(track, pack, settings, unit)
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
            {teachIdx + 1 < batch.units.length ? '下一单元' : '出作业'}
          </button>
        )}
      </main>
    )
  }

  if (stage === 'homework' && track && pack && settings && batch) {
    const allAnswered =
      questions.length > 0 && questions.every((q) => (answers[q.id] ?? '').trim() !== '')
    const judgedCount = Object.keys(results).length
    return (
      <main className="screen">
        <div className="topbar">
          <h1>作业</h1>
          <span className="sub">{judgedCount > 0 ? '已判分' : `${questions.length || '—'} 题`}</span>
        </div>
        {judging && <p className="hint">正在出题 / 判分…</p>}
        {err && (
          <section className="card">
            <h2>出错了</h2>
            <pre className="raw">{err}</pre>
            <div style={{ marginTop: 10 }}>
              <button
                className="btn ghost block"
                onClick={() => void genHomework(track, pack, settings, batch.units)}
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
                  <span
                    className={`badge ${
                      r.verdict === 'ok' ? 'ok' : r.verdict === 'partial' ? 'warn' : 'bad'
                    }`}
                  >
                    {VERDICT_LABEL[r.verdict]}
                  </span>
                )}
              </h2>
              <p style={{ color: 'var(--fg)', marginBottom: 10 }}>{q.prompt}</p>
              {q.type === 'choice' && q.options ? (
                q.options.map((opt, oi) => {
                  const picked = answers[q.id] === String(oi)
                  const isAnswer = r && oi === q.answerIndex
                  return (
                    <button
                      key={`${opt}-${oi}`}
                      className={`option ${picked ? 'on' : ''}`}
                      disabled={judgedCount > 0}
                      onClick={() => setAnswers({ ...answers, [q.id]: String(oi) })}
                      style={isAnswer ? { borderColor: 'var(--accent-dim)' } : undefined}
                    >
                      <span className="opt-title" style={{ fontSize: 14, lineHeight: 1.5 }}>
                        {opt}
                      </span>
                    </button>
                  )
                })
              ) : (
                <textarea
                  rows={3}
                  placeholder="写下你的答案"
                  value={answers[q.id] ?? ''}
                  disabled={judgedCount > 0}
                  onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                />
              )}
              {r && (
                <div style={{ marginTop: 12 }}>
                  {r.feedback && (
                    <div className="qa">
                      <span className="qa-label">点评</span>
                      <span className="qa-note">{r.feedback}</span>
                    </div>
                  )}
                  {r.refAnswer && (
                    <div className="qa">
                      <span className="qa-label">参考</span>
                      <span className="qa-ref">{r.refAnswer}</span>
                    </div>
                  )}
                </div>
              )}
            </section>
          )
        })}
        {questions.length > 0 && judgedCount === 0 && (
          <button
            className="btn block"
            disabled={!allAnswered || judging}
            onClick={() => void submitHomework(track, pack, settings, batch.units)}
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
        <span className="sub">{pack?.name ?? ''}</span>
      </div>

      <section className="card">
        <p style={{ fontSize: 18, lineHeight: 1.6, color: 'var(--fg)' }}>{settleLine || '…'}</p>
      </section>

      <section className="card">
        <h2>这一批</h2>
        <p>
          完成 {batch?.units.length ?? 0} 个单元 · 正确率 {Math.round(rate * 100)}%
        </p>
        <p className="hint" style={{ marginTop: 6 }}>
          {batch && batch.remaining > 0
            ? `队列里还有 ${batch.remaining} 个单元`
            : '队列已空，这个档位的内容学完了'}
        </p>
      </section>

      <div style={{ marginBottom: 10 }}>
        <Link
          to={`/review/${track?.id ?? ''}`}
          className="btn ghost block"
          style={{ textDecoration: 'none' }}
        >
          看这一天的解析
        </Link>
      </div>

      {batch && batch.units.length > 0 ? (
        <>
          <button
            className="btn block"
            disabled={busy}
            onClick={() => {
              if (!track || !pack || !settings) return
              setBusy(true)
              void startBatch(track, pack, settings).finally(() => setBusy(false))
            }}
          >
            {busy ? '准备中…' : '还有余力，继续下一批'}
          </button>
          <div className="row" style={{ marginTop: 10 }}>
            <Link to="/" className="btn ghost" style={{ textDecoration: 'none' }}>
              今天到这里
            </Link>
            <Link
              to={`/plan/${track?.id ?? ''}`}
              className="btn ghost"
              style={{ textDecoration: 'none' }}
            >
              看进度
            </Link>
          </div>
        </>
      ) : (
        <div className="row">
          <Link to="/" className="btn" style={{ textDecoration: 'none' }}>
            回今日
          </Link>
          <Link to="/setup" className="btn ghost" style={{ textDecoration: 'none' }}>
            新建学习线
          </Link>
        </div>
      )}
    </main>
  )
}
