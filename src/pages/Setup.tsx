import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { putProfile, type GoalKind } from '../lib/db'

const GOALS: { kind: GoalKind; title: string; desc: string }[] = [
  { kind: 'work_daily', title: '工作 + 日常交流', desc: '站会、review、和同事闲聊' },
  { kind: 'exam', title: '标准化考试', desc: '考研 / 四六级 / 雅思（v1 未内置考纲）' },
  { kind: 'travel', title: '出国旅游', desc: '问路、点餐、应急' },
  { kind: 'general', title: '没想那么细', desc: '先把能开口练起来' },
]

const MINUTES = [
  { v: 20, label: '20 分钟', desc: '一个单元 + 短作业，最小可用档' },
  { v: 30, label: '30 分钟', desc: '推荐：一个单元完整走完' },
  { v: 45, label: '45 分钟', desc: '能排两个单元，留出复盘' },
]

const LEVELS = [
  { v: 'A1', label: '完全零基础', desc: '基本没学过，或只认得零散单词' },
  { v: 'A2', label: '学过，很久没用', desc: '看着眼熟，一开口就卡' },
  { v: 'B1', label: '能看懂，不敢说', desc: '读文档没问题，口语短句为主' },
  { v: 'B2', label: '能交流，不够地道', desc: '意思能表达，但听着不像母语者' },
]

export default function Setup() {
  const nav = useNavigate()
  const [step, setStep] = useState(0)
  const [goalKind, setGoalKind] = useState<GoalKind>('work_daily')
  const [goalText, setGoalText] = useState('')
  const [deadline, setDeadline] = useState('')
  const [acceptance, setAcceptance] = useState('')
  const [dailyMinutes, setDailyMinutes] = useState(30)
  const [cefrSelf, setCefrSelf] = useState('A2')
  const [saving, setSaving] = useState(false)

  const finish = async () => {
    setSaving(true)
    try {
      await putProfile({
        goalKind,
        goalText:
          goalText.trim() ||
          GOALS.find((g) => g.kind === goalKind)?.title ||
          '工作与日常英语',
        deadline: deadline || undefined,
        acceptance: acceptance.trim() || undefined,
        dailyMinutes,
        cefrSelf,
      })
      nav('/assess')
    } finally {
      setSaving(false)
    }
  }

  const canNext = step !== 0 || true

  return (
    <main className="screen">
      <div className="topbar">
        <h1>建档</h1>
        <span className="sub">
          {step + 1} / 4
        </span>
      </div>

      <div className="bar" style={{ marginBottom: 18 }}>
        <i style={{ width: `${((step + 1) / 4) * 100}%` }} />
      </div>

      {step === 0 && (
        <>
          <p className="hint" style={{ marginBottom: 12 }}>
            目标越具体，后面的课越准。“学好英语”没法排课，“能在站会上说清我卡在哪”可以。
          </p>
          {GOALS.map((g) => (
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
              placeholder="例：能在 code review 里说清我的理由"
              value={goalText}
              onChange={(e) => setGoalText(e.target.value)}
            />
          </div>
        </>
      )}

      {step === 1 && (
        <>
          <p className="hint" style={{ marginBottom: 12 }}>
            这一步是把目标变成**可验收**的东西。不用都能填。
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
              placeholder="例：不看稿子完成一次 2 分钟的项目汇报"
              value={acceptance}
              onChange={(e) => setAcceptance(e.target.value)}
            />
          </div>
        </>
      )}

      {step === 2 && (
        <>
          <p className="hint" style={{ marginBottom: 12 }}>
            老实填。填 45 分钟但每天只做 10 分钟，会直接变成欠账。
          </p>
          {MINUTES.map((m) => (
            <button
              key={m.v}
              className={`option ${dailyMinutes === m.v ? 'on' : ''}`}
              onClick={() => setDailyMinutes(m.v)}
            >
              <span className="opt-title">{m.label}</span>
              <span className="opt-desc">{m.desc}</span>
            </button>
          ))}
        </>
      )}

      {step === 3 && (
        <>
          <p className="hint" style={{ marginBottom: 12 }}>
            自评只用来定起点。下一步有 4–12 道题实测，以实测为准。
          </p>
          {LEVELS.map((l) => (
            <button
              key={l.v}
              className={`option ${cefrSelf === l.v ? 'on' : ''}`}
              onClick={() => setCefrSelf(l.v)}
            >
              <span className="opt-title">{l.label}</span>
              <span className="opt-desc">{l.desc}</span>
            </button>
          ))}
        </>
      )}

      <div className="row" style={{ marginTop: 20 }}>
        {step > 0 && (
          <button className="btn ghost" onClick={() => setStep(step - 1)}>
            上一步
          </button>
        )}
        {step < 3 ? (
          <button className="btn" onClick={() => setStep(step + 1)} disabled={!canNext}>
            下一步
          </button>
        ) : (
          <button className="btn" onClick={() => void finish()} disabled={saving}>
            {saving ? '保存中…' : '开始摸底'}
          </button>
        )}
      </div>
    </main>
  )
}
