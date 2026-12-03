import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { db, getProfile, todayKey, type Profile } from '../lib/db'
import { buildWeek, homeworkMinutes, REVIEW_MIN, type WeekPlanResult } from '../lib/plan'
import { UNIT_BY_ID } from '../content/units'
import { LEVEL_LABEL } from '../lib/assess'

function fmtDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  const wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][dt.getDay()]
  return `${m} 月 ${d} 日 · ${wd}`
}

export default function Plan() {
  const nav = useNavigate()
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined)
  const [week, setWeek] = useState<WeekPlanResult | null>(null)
  const [saved, setSaved] = useState('')

  useEffect(() => {
    void (async () => {
      const p = await getProfile()
      if (!p) {
        nav('/setup', { replace: true })
        return
      }
      if (!p.cefrMeasured) {
        nav('/assess', { replace: true })
        return
      }
      setProfile(p)
      const w = buildWeek({ level: p.cefrMeasured, dailyMinutes: p.dailyMinutes })
      setWeek(w)

      // 落库：一份周计划 + 每天一个教学 session（M3 会按 phase 展开）
      const planId = `week-${w.days[0].date}`
      await db.plans.put({
        id: planId,
        weekStart: w.days[0].date,
        unitIds: w.unitIds,
        rationale: w.rationale,
        status: 'active',
      })
      await db.sessions.bulkPut(
        w.days
          .filter((d) => d.unitIds.length > 0)
          .map((d) => ({
            id: `${d.date}-teach`,
            date: d.date,
            phase: 'teach' as const,
            unitIds: d.unitIds,
            status: 'pending' as const,
            minutes: d.minutes,
          })),
      )
      setSaved(planId)
    })()
  }, [nav])

  if (!week || !profile) {
    return (
      <main className="screen">
        <div className="topbar">
          <h1>计划</h1>
        </div>
        <p className="hint">生成中…</p>
      </main>
    )
  }

  const today = todayKey()

  return (
    <main className="screen">
      <div className="topbar">
        <h1>第一周</h1>
        <span className="sub">{profile.cefrMeasured}</span>
      </div>

      <section className="card">
        <h2>怎么排的</h2>
        <p style={{ lineHeight: 1.65 }}>{week.rationale}</p>
      </section>

      <section className="card">
        <h2>起点判定</h2>
        <p>{LEVEL_LABEL[profile.cefrMeasured ?? 'A2'] ?? profile.cefrMeasured}</p>
        {profile.cefrSelf && profile.cefrSelf !== profile.cefrMeasured && (
          <p className="hint" style={{ marginTop: 6 }}>
            你自评 {profile.cefrSelf}，实测 {profile.cefrMeasured}。计划以实测为准。
          </p>
        )}
      </section>

      {week.days.map((d) => (
        <section className="card" key={d.date} style={d.date === today ? { borderColor: 'var(--accent-dim)' } : undefined}>
          <h2>
            {fmtDate(d.date)}
            {d.date === today && <span className="badge ok">今天</span>}
            {d.overBudget && <span className="badge warn">略超</span>}
          </h2>
          {d.unitIds.length === 0 ? (
            <p>休息日（没有排入单元）</p>
          ) : (
            <>
              <p className="hint" style={{ marginBottom: 8 }}>
                复习 {REVIEW_MIN} 分 + 教学 + 作业 {homeworkMinutes(profile.dailyMinutes)} 分 ≈{' '}
                {d.minutes} 分钟
              </p>
              {d.unitIds.map((id) => {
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
            </>
          )}
        </section>
      ))}

      <div className="row" style={{ marginTop: 6 }}>
        <Link to="/" className="btn" style={{ textDecoration: 'none' }}>
          去今日
        </Link>
        <Link to="/setup" className="btn ghost" style={{ textDecoration: 'none' }}>
          改目标
        </Link>
      </div>

      <p className="hint" style={{ marginTop: 14 }}>
        计划已存（{saved}）。教学与作业的每日闭环在 M3 实现；现在点「去今日」只能看到任务清单。
      </p>
    </main>
  )
}
