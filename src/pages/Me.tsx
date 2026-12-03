import { useEffect, useRef, useState } from 'react'
import { db, getSettings, saveSettings, type Settings } from '../lib/db'

const TABLES = [
  'profile',
  'settings',
  'units',
  'cards',
  'plans',
  'sessions',
  'attempts',
  'errorStats',
  'messages',
  'ledger',
  'kv',
] as const

export default function Me() {
  const [s, setS] = useState<Settings | null>(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const keyRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void getSettings().then(setS)
  }, [])

  const flash = (m: string) => {
    setMsg(m)
    setTimeout(() => setMsg(''), 2600)
  }

  const save = async () => {
    if (!s) return
    setBusy(true)
    try {
      await saveSettings({
        apiKey: s.apiKey.trim(),
        apiBase: s.apiBase.trim() || 'https://api.deepseek.com',
        teachModel: s.teachModel.trim() || 'deepseek-flash',
        judgeModel: s.judgeModel.trim() || 'deepseek-flash',
        planModel: s.planModel.trim() || 'deepseek-flash',
      })
      flash('已保存')
    } finally {
      setBusy(false)
    }
  }

  const exportAll = async () => {
    const dump: Record<string, unknown> = {
      __learnmate: 1,
      exportedAt: new Date().toISOString(),
    }
    for (const t of TABLES) {
      dump[t] = await db.table(t).toArray()
    }
    const text = JSON.stringify(dump, null, 2)
    try {
      await navigator.clipboard.writeText(text)
      flash('已复制到剪贴板（也可同时下载文件）')
    } catch {
      /* 剪贴板不可用时只下载 */
    }
    const blob = new Blob([text], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `learnmate-${new Date().toISOString().slice(0, 10)}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
    await saveSettings({ lastBackupAt: Date.now() })
  }

  const importAll = async (file: File) => {
    setBusy(true)
    try {
      const text = await file.text()
      const dump = JSON.parse(text) as Record<string, unknown>
      if (dump.__learnmate !== 1) throw new Error('不是本应用的备份文件')
      if (!confirm('导入会覆盖现有全部数据，确定？')) return
      for (const t of TABLES) {
        const rows = dump[t]
        if (!Array.isArray(rows)) continue
        await db.table(t).clear()
        await db.table(t).bulkPut(rows)
      }
      setS(await getSettings())
      flash('导入完成')
    } catch (e) {
      flash(`导入失败：${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const wipe = async () => {
    if (!confirm('清空全部本地数据？此操作不可撤销。')) return
    for (const t of TABLES) await db.table(t).clear()
    setS(await getSettings())
    flash('已清空')
  }

  if (!s) {
    return (
      <main className="screen">
        <div className="topbar">
          <h1>我的</h1>
        </div>
        <p className="hint">读取设置中…</p>
      </main>
    )
  }

  return (
    <main className="screen">
      <div className="topbar">
        <h1>我的</h1>
        <span className="sub">{msg}</span>
      </div>

      <section className="card">
        <h2>API Key</h2>
        <p style={{ marginBottom: 12 }}>
          Key 只存在这台设备的 IndexedDB 里，只会发往下面的端点。本应用没有任何遥测。
        </p>
        <div className="field">
          <label htmlFor="key">DeepSeek API Key</label>
          <input
            id="key"
            ref={keyRef}
            type="password"
            autoComplete="off"
            placeholder="sk-..."
            value={s.apiKey}
            onChange={(e) => setS({ ...s, apiKey: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="base">Base URL</label>
          <input
            id="base"
            value={s.apiBase}
            onChange={(e) => setS({ ...s, apiBase: e.target.value })}
          />
        </div>
      </section>

      <section className="card">
        <h2>模型分工</h2>
        <p style={{ marginBottom: 12 }}>
          三类任务的模型分开配：教学要快、判分要稳、排课要准。
        </p>
        <div className="field">
          <label htmlFor="teach">教学</label>
          <input
            id="teach"
            value={s.teachModel}
            onChange={(e) => setS({ ...s, teachModel: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="judge">判分</label>
          <input
            id="judge"
            value={s.judgeModel}
            onChange={(e) => setS({ ...s, judgeModel: e.target.value })}
          />
        </div>
        <div className="field" style={{ marginBottom: 0 }}>
          <label htmlFor="plan">排课 / 档案</label>
          <input
            id="plan"
            value={s.planModel}
            onChange={(e) => setS({ ...s, planModel: e.target.value })}
          />
        </div>
      </section>

      <button className="btn block" onClick={() => void save()} disabled={busy}>
        保存
      </button>

      <section className="card" style={{ marginTop: 18 }}>
        <h2>数据</h2>
        <p style={{ marginBottom: 12 }}>
          iOS 可能在存储紧张时清掉本地数据。建议每周导出一次。
          {s.lastBackupAt
            ? `上次导出：${new Date(s.lastBackupAt).toLocaleString('zh-CN')}`
            : '还没有导出过。'}
        </p>
        <div className="row">
          <button className="btn ghost" onClick={() => void exportAll()} disabled={busy}>
            导出
          </button>
          <button
            className="btn ghost"
            onClick={() => fileRef.current?.click()}
            disabled={busy}
          >
            导入
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void importAll(f)
          }}
        />
        <div style={{ marginTop: 10 }}>
          <button className="btn ghost block" onClick={() => void wipe()} disabled={busy}>
            清空本地数据
          </button>
        </div>
      </section>

      <p className="hint">
        v0.1.0 · M0 骨架。未实现：建档、摸底、排课、每日闭环、答疑。
      </p>
    </main>
  )
}
