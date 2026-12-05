import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { db, getTrack, shiftDay, todayKey, type Attempt, type Track } from '../lib/db'
import { getSubject } from '../subjects'
import { levelLabel, unitById } from '../subjects/types'

const VERDICT: Record<string, { label: string; cls: string }> = {
  ok: { label: '对', cls: 'ok' },
  partial: { label: '半对', cls: 'warn' },
  bad: { label: '错', cls: 'bad' },
}

function fmtDate(d: string): string {
  const [y, m, day] = d.split('-').map(Number)
  const dt = new Date(y, m - 1, day)
  const wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][dt.getDay()]
  return `${m} 月 ${day} 日 · ${wd}`
}

/**
 * 早期版本的 choice 题把答案存成了选项序号（"0".."3"）。
 * 这里做一次兼容显示，历史记录也能读。
 */
function displayAnswer(a: Attempt): string {
  const raw = (a.answer ?? '').trim()
  if (raw === '') return '（空）'
  if (a.type === 'choice' && /^[0-3]$/.test(raw)) return `选项 ${Number(raw) + 1}`
  return a.answer
}

export default function Review() {
  const { trackId = '' } = useParams()
  const [track, setTrack] = useState<Track | null>(null)
  const [date, setDate] = useState(todayKey())
  const [items, setItems] = useState<Attempt[] | null>(null)

  useEffect(() => {
    void (async () => setTrack((await getTrack(trackId)) ?? null))()
  }, [trackId])

  useEffect(() => {
    let alive = true
    void (async () => {
      setItems(null)
      const all = await db.attempts.where('trackId').equals(trackId).toArray()
      const rows = all
        .filter((a) => a.date === date)
        .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0))
      if (alive) setItems(rows)
    })()
    return () => {
      alive = false
    }
  }, [trackId, date])

  const pack = track ? getSubject(track.subjectId) : undefined
  const today = todayKey()
  const correct = items?.filter((a) => a.verdict === 'ok').length ?? 0
  const total = items?.length ?? 0
  const pct = total > 0 ? Math.round((correct / total) * 100) : 0

  return (
    <main className="screen">
      <div className="topbar">
        <h1>复盘</h1>
        <span className="sub">
          {pack && track ? `${pack.name} · ${levelLabel(pack, track.levelMeasured ?? '')}` : ''}
        </span>
      </div>

      <section className="card">
        <div className="row">
          <button className="btn ghost" onClick={() => setDate(shiftDay(date, -1))}>
            ← 前一天
          </button>
          <div style={{ textAlign: 'center', alignSelf: 'center', fontSize: 14 }}>
            {fmtDate(date)}
            {date === today && <span className="badge ok" style={{ marginLeft: 6 }}>今天</span>}
          </div>
          <button
            className="btn ghost"
            disabled={date >= today}
            onClick={() => setDate(shiftDay(date, 1))}
          >
            后一天 →
          </button>
        </div>
      </section>

      {items === null && <p className="hint">读取中…</p>}

      {items && items.length === 0 && (
        <section className="card">
          <h2>这天没有作业记录</h2>
          <p>做完一次作业（判分之后）就会自动存到这里，可以按天往回翻。</p>
        </section>
      )}

      {items && items.length > 0 && (
        <>
          <section className="card">
            <h2>
              正确率
              <span className={`badge ${pct >= 60 ? 'ok' : 'warn'}`}>{pct}%</span>
            </h2>
            <p>
              {total} 道题，答对 {correct} 道
            </p>
          </section>

          {items.map((a, i) => {
            const v = VERDICT[a.verdict ?? 'bad'] ?? VERDICT.bad
            const unit = pack ? unitById(pack, a.unitId) : undefined
            return (
              <section className="card" key={a.id}>
                <h2>
                  第 {i + 1} 题
                  <span className={`badge ${v.cls}`}>{v.label}</span>
                </h2>
                {unit && (
                  <p className="hint" style={{ marginBottom: 8 }}>
                    {unit.title}
                  </p>
                )}
                <p style={{ color: 'var(--fg)', marginBottom: 12, lineHeight: 1.55 }}>{a.prompt}</p>

                <div className="qa">
                  <span className="qa-label">你的答案</span>
                  <span className={a.verdict === 'ok' ? 'qa-ok' : 'qa-bad'}>
                    {displayAnswer(a)}
                  </span>
                </div>

                {a.refAnswer && (
                  <div className="qa">
                    <span className="qa-label">参考答案</span>
                    <span className="qa-ref">{a.refAnswer}</span>
                  </div>
                )}

                {a.feedback && (
                  <div className="qa">
                    <span className="qa-label">点评</span>
                    <span className="qa-note">{a.feedback}</span>
                  </div>
                )}

                {a.errorTags.length > 0 && (
                  <div className="chips" style={{ marginTop: 10 }}>
                    {a.errorTags.map((t) => (
                      <span className="chip" key={t}>
                        {t}
                      </span>
                    ))}
                  </div>
                )}
              </section>
            )
          })}
        </>
      )}

      <div className="row">
        <Link to="/" className="btn ghost" style={{ textDecoration: 'none' }}>
          回今日
        </Link>
        {track && (
          <Link to={`/plan/${track.id}`} className="btn ghost" style={{ textDecoration: 'none' }}>
            看进度
          </Link>
        )}
      </div>
    </main>
  )
}
