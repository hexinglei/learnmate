import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Attempt } from '../lib/db'
import type { Cefr } from '../content/units'
import { getProfile, putProfile, todayKey } from '../lib/db'
import { buildAssessment, decideLevel, LEVEL_LABEL } from '../lib/assess'
import { newId, recordAttempts } from '../lib/progress'

interface Logged {
  questionId: string
  unitId: string
  prompt: string
  chosen: string
  ref: string
  ok: boolean
  tags: string[]
  note: string
}

export default function Assess() {
  const nav = useNavigate()

  const stages = useMemo(() => {
    const all = buildAssessment(4)
    const levels: Cefr[] = ['A2', 'B1', 'B2']
    return levels.map((lv) => all.filter((q) => q.cefr === lv)).filter((s) => s.length > 0)
  }, [])

  const [stageIdx, setStageIdx] = useState(0)
  const [qIdx, setQIdx] = useState(0)
  const [chosen, setChosen] = useState<number | null>(null)
  const [log, setLog] = useState<Logged[]>([])
  const [stageResults, setStageResults] = useState<
    { cefr: Cefr; correct: number; total: number }[]
  >([])
  const [busy, setBusy] = useState(false)

  const stage = stages[stageIdx]
  const q = stage?.[qIdx]
  const totalQuestions = stages.reduce((s, x) => s + x.length, 0)

  const finish = async (results: { cefr: Cefr; correct: number; total: number }[], finalLog: Logged[]) => {
    setBusy(true)
    try {
      const level = decideLevel(results)
      await putProfile({ cefrMeasured: level, cefrCurrent: level })

      const date = todayKey()
      const attempts: Attempt[] = finalLog.map((l) => ({
        id: newId('a'),
        date,
        unitId: l.unitId,
        type: 'choice',
        prompt: l.prompt,
        answer: l.chosen,
        score: l.ok ? 1 : 0,
        verdict: l.ok ? 'ok' : 'bad',
        errorTags: l.ok ? [] : l.tags,
        feedback: l.note,
        refAnswer: l.ref,
      }))
      await recordAttempts(attempts)
      nav('/plan')
    } finally {
      setBusy(false)
    }
  }

  const advance = (nextLog: Logged[], results: { cefr: Cefr; correct: number; total: number }[]) => {
    const current = stage
    if (qIdx + 1 < current.length) {
      setQIdx(qIdx + 1)
      setChosen(null)
      return
    }
    // 本段结束，判断是否继续
    const result = results[results.length - 1]
    const passed = result.correct * 2 >= result.total
    const isLast = stageIdx >= stages.length - 1
    if (!passed || isLast) {
      void finish(results, nextLog)
      return
    }
    setStageIdx(stageIdx + 1)
    setQIdx(0)
    setChosen(null)
  }

  const pick = (idx: number) => {
    if (chosen !== null || busy || !q) return
    setChosen(idx)
    const ok = idx === q.answerIndex
    const entry: Logged = {
      questionId: q.id,
      unitId: q.unitId,
      prompt: q.prompt,
      chosen: q.options[idx],
      ref: q.options[q.answerIndex],
      ok,
      tags: q.tags,
      note: q.note,
    }
    const nextLog = [...log, entry]

    const prev = stageResults.find((s) => s.cefr === stage[0].cefr)
    const nextResults = prev
      ? stageResults.map((s) =>
          s.cefr === prev.cefr
            ? { ...s, correct: s.correct + (ok ? 1 : 0) }
            : s,
        )
      : [
          ...stageResults,
          { cefr: stage[0].cefr, correct: ok ? 1 : 0, total: stage.length },
        ]

    setLog(nextLog)
    setStageResults(nextResults)
    window.setTimeout(() => advance(nextLog, nextResults), 240)
  }

  const skipWithSelf = async () => {
    setBusy(true)
    try {
      const p = await getProfile()
      const level = p?.cefrSelf ?? 'A2'
      await putProfile({ cefrMeasured: level, cefrCurrent: level })
      nav('/plan')
    } finally {
      setBusy(false)
    }
  }

  if (!q) {
    return (
      <main className="screen">
        <div className="topbar">
          <h1>摸底</h1>
        </div>
        <p className="hint">题目生成失败。检查内容包是否为空。</p>
      </main>
    )
  }

  const stageLabel = stage[0].cefr
  const answered = stageResults.reduce((s, x) => s + x.total, 0)
  const progress = ((answered + qIdx) / Math.max(totalQuestions, 1)) * 100

  return (
    <main className="screen">
      <div className="topbar">
        <h1>摸底</h1>
        <span className="sub">
          {stageLabel} · {qIdx + 1}/{stage.length}
        </span>
      </div>

      <div className="bar" style={{ marginBottom: 18 }}>
        <i style={{ width: `${Math.min(progress, 100)}%` }} />
      </div>

      <p className="hint" style={{ marginBottom: 10 }}>
        选最自然的那一句。这里只定起点，不算成绩。
      </p>

      <section className="card">
        <p style={{ color: 'var(--fg)', fontSize: 17, lineHeight: 1.5 }}>{q.prompt}</p>
        <p className="hint" style={{ marginTop: 8 }}>
          里：{q.unitTitle}
        </p>
      </section>

      {q.options.map((opt, i) => (
        <button
          key={opt}
          className={`option ${chosen === i ? 'on' : ''}`}
          onClick={() => pick(i)}
          disabled={chosen !== null}
        >
          <span className="opt-title" style={{ fontFamily: 'ui-monospace, monospace' }}>
            {opt}
          </span>
        </button>
      ))}

      <div style={{ marginTop: 22 }}>
        <button className="btn ghost block" onClick={() => void skipWithSelf()} disabled={busy}>
          跳过摸底，按自评档位生成计划
        </button>
      </div>

      <p className="hint" style={{ marginTop: 12 }}>
        {LEVEL_LABEL.B1}
      </p>
    </main>
  )
}
