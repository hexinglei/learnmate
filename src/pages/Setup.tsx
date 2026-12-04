import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { newId, putTrack } from '../lib/db'
import { SUBJECTS } from '../subjects'
import type { SubjectPack } from '../subjects/types'

export default function Setup() {
  const nav = useNavigate()
  const [pack, setPack] = useState<SubjectPack | null>(null)
  const [step, setStep] = useState(0)
  const [goalKind, setGoalKind] = useState('')
  const [goalText, setGoalText] = useState('')
  const [deadline, setDeadline] = useState('')
  const [acceptance, setAcceptance] = useState('')
  const [dailyMinutes, setDailyMinutes] = useState(30)
  const [level, setLevel] = useState('')
  const [saving, setSaving] = useState(false)

  const pickSubject = (p: SubjectPack) => {
    setPack(p)
    setGoalKind(p.goals[0]?.kind ?? 'general')
    setDailyMinutes(p.defaultMinutes)
    setLevel(p.levels[0]?.id ?? '')
    setStep(1)
  }

  const finish = async () => {
    if (!pack) return
    setSaving(true)
    try {
      const id = newId(`t-${pack.id}`)
      await putTrack({
        id,
        subjectId: pack.id,
        goalKind,
        goalText:
          goalText.trim() ||
          pack.goals.find((g) => g.kind === goalKind)?.title ||
          pack.name,
        acceptance: acceptance.trim() || undefined,
        deadline: deadline || undefined,
        dailyMinutes,
        levelMeasured: level,
        levelCurrent: level,
        status: 'active',
      })
      nav(`/lesson/${id}`)
    } finally {
      setSaving(false)
    }
  }

  if (!pack) {
    return (
      <main className="screen">
        <div className="topbar">
          <h1>新学习线</h1>
          <span className="sub">选科目</span>
        </div>
        <p className="hint" style={{ marginBottom: 12 }}>
          每条学习线独立计算预算、进度和错题画像，可以同时开多条。
        </p>
        {SUBJECTS.map((s) => (
          <button key={s.id} className="option" onClick={() => pickSubject(s)}>
            <span className="opt-title">{s.name}</span>
            <span className="opt-desc">
              {s.tagline} · {s.units.length} 个单元 · {s.levels.length} 个档位
            </span>
          </button>
        ))}
      </main>
    )
  }

  const steps = 4

  return (
    <main className="screen">
      <div className="topbar">
        <h1>{pack.name}</h1>
        <span className="sub">
          {step} / {steps}
        </span>
      </div>

      <div className="bar" style={{ marginBottom: 18 }}>
        <i style={{ width: `${(step / steps) * 100}%` }} />
      </div>

      {step === 1 && (
        <>
          <p className="hint" style={{ marginBottom: 12 }}>
            目标越具体，课越准。
          </p>
          {pack.goals.map((g) => (
            <button
              key={g.kind}
              className={`option ${goalKind === g.kind ? 'on' : ''}`}
              onClick={() => setGoalKind(g.kind)}
            >
              <span className="opt-title">{g.title}</span>
              <span className="opt-desc">{g.desc}</span>
            </button>
          ))}
          <div className="field" style={{ marginTop: 14 }}>
            <label htmlFor="gt">用一句话说你的目标（可留空）</label>
            <input
              id="gt"
              placeholder="例：能独立设计一次代码模型选型评测"
              value={goalText}
              onChange={(e) => setGoalText(e.target.value)}
            />
          </div>
        </>
      )}

      {step === 2 && (
        <>
          <p className="hint" style={{ marginBottom: 12 }}>
            把目标变成可验收的东西，都可以留空。
          </p>
          <div className="field">
            <label htmlFor="dl">希望什么时候达到（可选）</label>
            <input
              id="dl"
              type="date"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="ac">怎么算学会了（一句话）</label>
            <input
              id="ac"
              placeholder="例：能指着一份评测报告说出它三条不可信的理由"
              value={acceptance}
              onChange={(e) => setAcceptance(e.target.value)}
            />
          </div>
        </>
      )}

      {step === 3 && (
        <>
          <p className="hint" style={{ marginBottom: 12 }}>
            老实填。填多了会变成欠账。
          </p>
          {pack.minuteOptions.map((m) => (
            <button
              key={m}
              className={`option ${dailyMinutes === m ? 'on' : ''}`}
              onClick={() => setDailyMinutes(m)}
            >
              <span className="opt-title">{m} 分钟</span>
              <span className="opt-desc">
                {m <= 20 ? '一个单元 + 短作业' : m <= 30 ? '一个单元完整走完' : '一到两个单元'}
              </span>
            </button>
          ))}
        </>
      )}

      {step === 4 && (
        <>
          <p className="hint" style={{ marginBottom: 12 }}>
            自评只定起点，进课后有摸底实测，以实测为准。
          </p>
          {pack.levels.map((l) => (
            <button
              key={l.id}
              className={`option ${level === l.id ? 'on' : ''}`}
              onClick={() => setLevel(l.id)}
            >
              <span className="opt-title">{l.label}</span>
              <span className="opt-desc">{l.blurb}</span>
            </button>
          ))}
        </>
      )}

      <div className="row" style={{ marginTop: 20 }}>
        {step > 1 && (
          <button className="btn ghost" onClick={() => setStep(step - 1)}>
            上一步
          </button>
        )}
        {step < steps ? (
          <button className="btn" onClick={() => setStep(step + 1)}>
            下一步
          </button>
        ) : (
          <button className="btn" onClick={() => void finish()} disabled={saving}>
            {saving ? '创建中…' : '创建学习线'}
          </button>
        )}
      </div>
    </main>
  )
}
