import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { activeTracks } from '../lib/db'
import { batchForTrack, type TrackBatch } from '../lib/daily'
import { kindLabel, levelLabel } from '../subjects/types'
import { isStandalone } from '../lib/env'

export default function Today() {
  const [batches, setBatches] = useState<TrackBatch[] | null>(null)

  useEffect(() => {
    void (async () => {
      const tracks = await activeTracks()
      const out: TrackBatch[] = []
      for (const t of tracks) {
        const b = await batchForTrack(t)
        if (b) out.push(b)
      }
      setBatches(out)
    })()
  }, [])

  const today = new Date().toLocaleDateString('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  })

  if (batches === null) {
    return (
      <main className="screen">
        <div className="topbar">
          <h1>今日</h1>
        </div>
        <p className="hint">读取中…</p>
      </main>
    )
  }

  const totalMinutes = batches.reduce((s, b) => s + b.minutes, 0)

  return (
    <main className="screen">
      <div className="topbar">
        <h1>今日</h1>
        <span className="sub">
          {today}
          {batches.length > 0 ? ` · 约 ${totalMinutes} 分钟` : ''}
        </span>
      </div>

      {batches.length === 0 && (
        <section className="card">
          <h2>还没有学习线</h2>
          <p style={{ marginBottom: 12 }}>
            一条学习线 = 一个科目 + 一套目标。可以同时开多条，每条有自己的每日预算和进度。
          </p>
          <Link to="/setup" className="btn block" style={{ textDecoration: 'none' }}>
            新建学习线
          </Link>
        </section>
      )}

      {batches.map((b) => {
        const t = b.track
        const lvl = levelLabel(b.pack, t.levelMeasured ?? b.pack.levels[0]?.id ?? '')
        const empty = b.units.length === 0
        return (
          <section className="card" key={t.id}>
            <h2>
              {b.pack.name}
              {b.streak > 0 && <span className="badge ok">连续 {b.streak} 天</span>}
              {b.debtMinutes > 0 && <span className="badge warn">欠 {b.debtMinutes} 分</span>}
            </h2>
            <p className="hint" style={{ marginBottom: 10 }}>
              {t.goalText} · {lvl} · 每天 {t.dailyMinutes} 分钟
            </p>

            {empty ? (
              <p style={{ marginBottom: 12 }}>这条线的内容学完了（{lvl} 及以下已无未学单元）。</p>
            ) : (
              <>
                <p className="hint" style={{ marginBottom: 8 }}>
                  {b.dueCards > 0 ? `复习 ${b.dueCards} 张卡 · ` : ''}
                  {b.units.length} 个单元 · 约 {b.minutes} 分钟
                </p>
                {b.units.map((u) => (
                  <div className="unitline" key={u.id}>
                    <span className="badge">{kindLabel(b.pack, u.kind)}</span>
                    <span className="unit-title">{u.title}</span>
                    <span className="badge">{u.level}</span>
                  </div>
                ))}
              </>
            )}

            <div style={{ marginTop: 14 }}>
              {empty ? (
                <Link
                  to={`/plan/${t.id}`}
                  className="btn ghost block"
                  style={{ textDecoration: 'none' }}
                >
                  看这条线的队列
                </Link>
              ) : (
                <Link
                  to={`/lesson/${t.id}`}
                  className="btn block"
                  style={{ textDecoration: 'none' }}
                >
                  开始
                </Link>
              )}
            </div>
          </section>
        )
      })}

      {batches.length > 0 && (
        <div className="row" style={{ marginTop: 6 }}>
          <Link to="/setup" className="btn ghost" style={{ textDecoration: 'none' }}>
            + 新学习线
          </Link>
          <Link to="/me" className="btn ghost" style={{ textDecoration: 'none' }}>
            设置
          </Link>
        </div>
      )}

      {!isStandalone() && (
        <p className="hint" style={{ marginTop: 14 }}>
          提示：从 Safari 分享菜单「添加到主屏幕」，再打开，体验更接近原生。
        </p>
      )}
    </main>
  )
}
