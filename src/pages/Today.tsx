import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { db, getProfile, todayKey, type Profile, type Session } from '../lib/db'
import { UNIT_BY_ID } from '../content/units'
import { topErrorTags } from '../lib/progress'
import { isStandalone } from '../lib/env'

export default function Today() {
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined)
  const [session, setSession] = useState<Session | null>(null)
  const [errors, setErrors] = useState<{ tag: string; count: number }[]>([])
  const [streak, setStreak] = useState(0)

  useEffect(() => {
    void (async () => {
      const p = await getProfile()
      setProfile(p ?? null)
      if (p?.cefrMeasured) {
        const s = await db.sessions.get(`${todayKey()}-teach`)
        setSession(s ?? null)
        setErrors(await topErrorTags(5))
        const entry = await db.ledger.get(todayKey())
        setStreak(entry?.streak ?? 0)
      }
    })()
  }, [])

  const today = new Date().toLocaleDateString('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  })

  if (profile === undefined) {
    return (
      <main className="screen">
        <div className="topbar">
          <h1>今日</h1>
        </div>
        <p className="hint">读取中…</p>
      </main>
    )
  }

  if (!profile) {
    return (
      <main className="screen">
        <div className="topbar">
          <h1>今日</h1>
          <span className="sub">{today}</span>
        </div>
        <section className="card">
          <h2>还没建档</h2>
          <p style={{ marginBottom: 12 }}>
            四步，两分钟。目标、期限、每天能投入多久、自评水平——然后摸底定起点。
          </p>
          <Link to="/setup" className="btn block" style={{ textDecoration: 'none' }}>
            开始建档
          </Link>
        </section>
        <p className="hint">
          {isStandalone()
            ? '已在独立 App 模式运行。'
            : '提示：先从 Safari 分享菜单「添加到主屏幕」，再打开，体验更接近原生。'}
        </p>
      </main>
    )
  }

  if (!profile.cefrMeasured) {
    return (
      <main className="screen">
        <div className="topbar">
          <h1>今日</h1>
          <span className="sub">{today}</span>
        </div>
        <section className="card">
          <h2>还差一步：摸底</h2>
          <p style={{ marginBottom: 12 }}>
            4–12 道选择题，定你的真实起点。这一步判错了整条计划都会歪，所以只用客观题、不上模型。
          </p>
          <Link to="/assess" className="btn block" style={{ textDecoration: 'none' }}>
            开始摸底
          </Link>
        </section>
      </main>
    )
  }

  return (
    <main className="screen">
      <div className="topbar">
        <h1>今日</h1>
        <span className="sub">
          {today} · {profile.cefrMeasured}
        </span>
      </div>

      <section className="card">
        <h2>
          今日任务
          {streak > 0 && <span className="badge ok">连续 {streak} 天</span>}
        </h2>
        {!session || session.unitIds.length === 0 ? (
          <p>今天没有安排单元，去「计划」看看本周。</p>
        ) : (
          <>
            <p className="hint" style={{ marginBottom: 10 }}>
              预计 {session.minutes} 分钟：复习 → 教学 → 作业 → 结算
            </p>
            {session.unitIds.map((id) => {
              const u = UNIT_BY_ID.get(id)
              if (!u) return null
              return (
                <div className="unitline" key={id}>
                  <span className={`badge ${u.domain === 'grammar' ? 'warn' : ''}`}>
                    {u.domain === 'grammar' ? '语法' : '场景'}
                  </span>
                  <span className="unit-title">{u.title}</span>
                  <span className="badge">{u.cefr}</span>
                </div>
              )
            })}
            <div style={{ marginTop: 14 }}>
              <Link to="/lesson" className="btn block" style={{ textDecoration: 'none' }}>
                开始今天的课
              </Link>
            </div>
          </>
        )}
      </section>

      {errors.length > 0 && (
        <section className="card">
          <h2>错题画像</h2>
          <p style={{ marginBottom: 8 }}>
            这些是你摸底里错得最多的点，后面的课会重点回炉。
          </p>
          <div className="chips">
            {errors.map((e) => (
              <span className="chip" key={e.tag}>
                {e.tag}
                <b>{e.count}</b>
              </span>
            ))}
          </div>
        </section>
      )}

      <section className="card">
        <h2>目标</h2>
        <p>{profile.goalText}</p>
        {profile.acceptance && (
          <p className="hint" style={{ marginTop: 6 }}>
            验收标准：{profile.acceptance}
          </p>
        )}
        <p className="hint" style={{ marginTop: 6 }}>
          每天 {profile.dailyMinutes} 分钟 · 自评 {profile.cefrSelf ?? '—'} · 实测{' '}
          {profile.cefrMeasured}
        </p>
      </section>

      <div className="row">
        <Link to="/plan" className="btn ghost" style={{ textDecoration: 'none' }}>
          本周计划
        </Link>
        <Link to="/me" className="btn ghost" style={{ textDecoration: 'none' }}>
          设置
        </Link>
      </div>
    </main>
  )
}
