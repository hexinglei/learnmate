import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { activeTracks, db } from '../lib/db'
import { batchForTrack, type TrackBatch } from '../lib/daily'
import { kindLabel, levelLabel } from '../subjects/types'
import { isStandalone } from '../lib/env'

export default function Today() {
  const [batches, setBatches] = useState<TrackBatch[] | null>(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    void (async () => {
      try {
        const tracks = await activeTracks()
        const out: TrackBatch[] = []
        for (const t of tracks) {
          const b = await batchForTrack(t)
          if (b) out.push(b)
        }
        setBatches(out)
      } catch (e) {
        // 关键：失败也要落到一个有出口的状态，不能让页面永远「读取中」
        setErr(e instanceof Error ? `${e.name}: ${e.message}` : String(e))
        setBatches([])
      }
    })()
  }, [])

  const resetDb = async () => {
    if (!confirm('清空本地数据库？这会删除全部学习记录、卡片与作答，不可撤销。')) return
    try {
      await db.delete()
    } finally {
      location.reload()
    }
  }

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

  if (err) {
    return (
      <main className="screen">
        <div className="topbar">
          <h1>今日</h1>
        </div>
        <section className="card">
          <h2>本地数据库打不开</h2>
          <p style={{ marginBottom: 10 }}>
            你的数据可能还在，只是打不开。先试「重试」；还不行再考虑重置（会清空全部记录）。
          </p>
          <pre className="raw">{err}</pre>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn" onClick={() => location.reload()}>
              重试
            </button>
            <button className="btn ghost" onClick={() => void resetDb()}>
              清空数据库
            </button>
          </div>
        </section>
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
            <div style={{ marginTop: 8 }}>
              <Link
                to={`/review/${t.id}`}
                className="btn ghost block"
                style={{ textDecoration: 'none' }}
              >
                复盘 / 看解析
              </Link>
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
