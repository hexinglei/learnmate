import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { db, getTrack, type Plan as PlanRow, type Track } from '../lib/db'
import { batchForTrack, doneUnitIds, type TrackBatch } from '../lib/daily'
import { kindLabel, levelLabel } from '../subjects/types'
import { buildQueue } from '../lib/plan'

export default function Plan() {
  const { trackId = '' } = useParams()
  const [track, setTrack] = useState<Track | null | undefined>(undefined)
  const [batch, setBatch] = useState<TrackBatch | null>(null)
  const [plan, setPlan] = useState<PlanRow | undefined>(undefined)
  const [doneCount, setDoneCount] = useState(0)
  const [totalCount, setTotalCount] = useState(0)

  useEffect(() => {
    void (async () => {
      const t = await getTrack(trackId)
      setTrack(t ?? null)
      if (!t) return
      const b = await batchForTrack(t)
      setBatch(b)
      setPlan(await db.plans.get(t.id))
      const done = await doneUnitIds(t.id)
      setDoneCount(done.size)
      if (b) {
        const q = buildQueue(b.pack, t.levelMeasured ?? b.pack.levels[0]?.id ?? '', done)
        setTotalCount(done.size + q.units.length)
      }
    })()
  }, [trackId])

  if (track === undefined) {
    return (
      <main className="screen">
        <p className="hint">读取中…</p>
      </main>
    )
  }

  if (!track || !batch) {
    return (
      <main className="screen">
        <div className="topbar">
          <h1>计划</h1>
        </div>
        <p className="hint">找不到这条学习线。</p>
        <Link to="/" className="btn ghost block" style={{ textDecoration: 'none' }}>
          回今日
        </Link>
      </main>
    )
  }

  const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0

  return (
    <main className="screen">
      <div className="topbar">
        <h1>{batch.pack.name}</h1>
        <span className="sub">
          {levelLabel(batch.pack, track.levelMeasured ?? '')} · 每天 {track.dailyMinutes} 分钟
        </span>
      </div>

      <section className="card">
        <h2>进度</h2>
        <p style={{ marginBottom: 8 }}>
          已学 {doneCount} / {totalCount} 个单元（{pct}%）
        </p>
        <div className="bar">
          <i style={{ width: `${pct}%` }} />
        </div>
        <p className="hint" style={{ marginTop: 10 }}>
          连续 {batch.streak} 天 ·{' '}
          {batch.debtMinutes > 0 ? `欠账 ${batch.debtMinutes} 分钟` : '没有欠账'} · 待复习{' '}
          {batch.dueCards} 张卡
        </p>
      </section>

      <section className="card">
        <h2>怎么排的</h2>
        <p style={{ lineHeight: 1.65 }}>{plan?.rationale ?? '（还没有生成队列）'}</p>
        <p className="hint" style={{ marginTop: 8 }}>
          队列是「还没学的单元」，学完一批自然前移——想多学一天的量，进课里点「继续」就行。
        </p>
      </section>

      <section className="card">
        <h2>接下来</h2>
        {batch.units.length === 0 ? (
          <p>队列已空：这个档位及以下的所有单元都学完了。</p>
        ) : (
          batch.units.map((u) => (
            <div className="unitline" key={u.id}>
              <span className="badge">{kindLabel(batch.pack, u.kind)}</span>
              <span className="unit-title">{u.title}</span>
              <span className="badge">{u.level}</span>
            </div>
          ))
        )}
        <p className="hint" style={{ marginTop: 10 }}>
          队列里还有 {batch.remaining} 个单元。
        </p>
      </section>

      <div className="row">
        {batch.units.length > 0 && (
          <Link to={`/lesson/${track.id}`} className="btn" style={{ textDecoration: 'none' }}>
            去学这一批
          </Link>
        )}
        <Link to="/" className="btn ghost" style={{ textDecoration: 'none' }}>
          回今日
        </Link>
      </div>
    </main>
  )
}
