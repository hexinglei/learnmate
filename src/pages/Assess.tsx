import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { getTrack, newId, putTrack, todayKey, type Attempt, type Track } from '../lib/db'
import { getSubject } from '../subjects'
import { buildQuiz, decideLevel, type QuizQuestion, type SubjectPack } from '../subjects/types'
import { recordAttempts } from '../lib/progress'

interface Logged {
  q: QuizQuestion
  chosen: string
  ok: boolean
}

export default function Assess() {
  const { trackId = '' } = useParams()
  const nav = useNavigate()
  const [track, setTrack] = useState<Track | null | undefined>(undefined)

  useEffect(() => {
    void (async () => setTrack((await getTrack(trackId)) ?? null))()
  }, [trackId])

  const pack = track ? getSubject(track.subjectId) : undefined

  const stages = useMemo(() => {
    if (!pack) return [] as QuizQuestion[][]
    const all = buildQuiz(pack, pack.quizPerStage)
    return pack.levels
      .slice()
      .sort((a, b) => a.rank - b.rank)
      .map((lv) => all.filter((q) => q.level === lv.id))
      .filter((s) => s.length > 0)
  }, [pack])

  const [idx, setIdx] = useState(0)
  const [qIdx, setQIdx] = useState(0)
  const [chosen, setChosen] = useState<number | null>(null)
  const [log, setLog] = useState<Logged[]>([])
  const [results, setResults] = useState<{ level: string; correct: number; total: number }[]>([])
  const [busy, setBusy] = useState(false)

  const stage = stages[idx]
  const q = stage?.[qIdx]

  const finish = async (
    finalResults: { level: string; correct: number; total: number }[],
    finalLog: Logged[],
    p: SubjectPack,
  ) => {
    if (!track) return
    setBusy(true)
    try {
      const level = decideLevel(p, finalResults)
      await putTrack({ id: track.id, levelMeasured: level, levelCurrent: level })

      const attempts: Attempt[] = finalLog.map((l) => ({
        id: newId('a'),
        trackId: track.id,
        date: todayKey(),
        unitId: l.q.unitId,
        type: 'choice',
        prompt: l.q.prompt,
        answer: l.chosen,
        score: l.ok ? 1 : 0,
        verdict: l.ok ? 'ok' : 'bad',
        errorTags: l.ok ? [] : l.q.tags,
        feedback: l.q.note,
        refAnswer: l.q.options[l.q.answerIndex],
      }))
      await recordAttempts(attempts)
      nav(`/lesson/${track.id}`, { replace: true })
    } finally {
      setBusy(false)
    }
  }

  const advance = (
    nextLog: Logged[],
    nextResults: { level: string; correct: number; total: number }[],
    p: SubjectPack,
  ) => {
    const cur = stages[idx]
    if (qIdx + 1 < cur.length) {
      setQIdx(qIdx + 1)
      setChosen(null)
      return
    }
    const last = nextResults[nextResults.length - 1]
    const passed = last && last.correct * 2 >= last.total
    const isLast = idx >= stages.length - 1
    if (!passed || isLast) {
      void finish(nextResults, nextLog, p)
      return
    }
    setIdx(idx + 1)
    setQIdx(0)
    setChosen(null)
  }

  const pick = (i: number) => {
    if (chosen !== null || busy || !q || !pack) return
    setChosen(i)
    const ok = i === q.answerIndex
    const nextLog = [...log, { q, chosen: q.options[i], ok }]

    const levelId = stages[idx][0].level
    const prev = results.find((r) => r.level === levelId)
    const nextResults = prev
      ? results.map((r) => (r.level === levelId ? { ...r, correct: r.correct + (ok ? 1 : 0) } : r))
      : [...results, { level: levelId, correct: ok ? 1 : 0, total: stages[idx].length }]

    setLog(nextLog)
    setResults(nextResults)
    window.setTimeout(() => advance(nextLog, nextResults, pack), 240)
  }

  const skip = async () => {
    if (!track) return
    setBusy(true)
    try {
      const lv = track.levelMeasured ?? pack?.levels[0]?.id ?? ''
      await putTrack({ id: track.id, levelMeasured: lv, levelCurrent: lv })
      nav(`/lesson/${track.id}`, { replace: true })
    } finally {
      setBusy(false)
    }
  }

  if (track === undefined) {
    return (
      <main className="screen">
        <p className="hint">读取中…</p>
      </main>
    )
  }

  if (!track || !pack) {
    return (
      <main className="screen">
        <div className="topbar">
          <h1>摸底</h1>
        </div>
        <p className="hint">找不到这条学习线。</p>
      </main>
    )
  }

  if (!q) {
    return (
      <main className="screen">
        <div className="topbar">
          <h1>摸底</h1>
        </div>
        <p className="hint">题库为空。</p>
        <button className="btn block" onClick={() => void skip()}>
          跳过，用自评档位
        </button>
      </main>
    )
  }

  const total = stages.reduce((s, x) => s + x.length, 0)
  const done = results.reduce((s, x) => s + x.total, 0)
  const progress = ((done + qIdx) / Math.max(total, 1)) * 100

  return (
    <main className="screen">
      <div className="topbar">
        <h1>摸底</h1>
        <span className="sub">
          {stage[0].level} · {qIdx + 1}/{stage.length}
        </span>
      </div>

      <div className="bar" style={{ marginBottom: 18 }}>
        <i style={{ width: `${Math.min(progress, 100)}%` }} />
      </div>

      <p className="hint" style={{ marginBottom: 10 }}>
        选最准确的那一项。这里只定起点，不算成绩。
      </p>

      <section className="card">
        <p style={{ color: 'var(--fg)', fontSize: 16, lineHeight: 1.55 }}>{q.prompt}</p>
        <p className="hint" style={{ marginTop: 8 }}>
          出自：{q.unitTitle}
        </p>
      </section>

      {q.options.map((opt, i) => (
        <button
          key={`${opt}-${i}`}
          className={`option ${chosen === i ? 'on' : ''}`}
          onClick={() => pick(i)}
          disabled={chosen !== null}
        >
          <span className="opt-title" style={{ fontSize: 14, lineHeight: 1.5 }}>
            {opt}
          </span>
        </button>
      ))}

      <div style={{ marginTop: 22 }}>
        <button className="btn ghost block" onClick={() => void skip()} disabled={busy}>
          跳过摸底，用自评档位
        </button>
      </div>
    </main>
  )
}
