import { useCallback, useEffect, useMemo, useState } from 'react'
import { db, getSettings } from '../lib/db'
import { deviceReport, storageReport, type DeviceReport } from '../lib/env'
import {
  probeChat,
  probeStream,
  type LLMConfig,
  type ProbeResult,
  type StreamProbeResult,
} from '../lib/llm/client'

type Status = 'idle' | 'running' | 'ok' | 'bad' | 'warn'

interface Row {
  id: string
  name: string
  status: Status
  detail: [string, string][]
  raw?: string
}

const CHECK_META: { id: string; name: string }[] = [
  { id: 'env', name: '运行形态' },
  { id: 'sw', name: 'Service Worker' },
  { id: 'storage', name: '存储持久化' },
  { id: 'idb', name: 'IndexedDB 往返' },
  { id: 'key', name: 'API Key 配置' },
  { id: 'cors', name: 'CORS + Key 有效性' },
  { id: 'stream', name: 'SSE 流式' },
  { id: 'thinking', name: '思考模式延迟' },
]

const BADGE: Record<Status, { cls: string; text: string }> = {
  idle: { cls: '', text: '未运行' },
  running: { cls: 'run', text: '运行中' },
  ok: { cls: 'ok', text: '通过' },
  bad: { cls: 'bad', text: '失败' },
  warn: { cls: 'warn', text: '注意' },
}

function initialRows(): Row[] {
  return CHECK_META.map((m) => ({ ...m, status: 'idle', detail: [] }))
}

function str(v: unknown): string {
  if (v === undefined || v === null) return '—'
  if (typeof v === 'boolean') return v ? '是' : '否'
  return String(v)
}

export default function SelfCheck() {
  const [rows, setRows] = useState<Row[]>(initialRows)
  const [dev, setDev] = useState<DeviceReport | null>(null)
  const [cfg, setCfg] = useState<LLMConfig | null>(null)
  const [copied, setCopied] = useState(false)

  const patch = useCallback((id: string, up: Partial<Row>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...up } : r)))
  }, [])

  const runEnv = useCallback(async () => {
    const d = await deviceReport()
    setDev(d)
    patch('env', {
      status: d.standalone ? 'ok' : 'warn',
      detail: [
        ['独立运行', d.standalone ? '是' : '否（浏览器标签）'],
        ['iOS', d.ios ? '是' : '否'],
        ['视口', `${d.viewport} @${d.dpr}x`],
        ['安全区', `上 ${d.safeArea.top} / 下 ${d.safeArea.bottom}`],
        ['时区', d.timezone],
      ],
      raw: d.ua,
      }),
    patch('sw', {
      status: d.swRegistered > 0 ? 'ok' : 'bad',
      detail: [['注册数', String(d.swRegistered)]],
      raw: d.swRegistered === 0 && d.standalone ? '独立模式但没有 SW，缓存不会生效' : undefined,
    })
  }, [patch])

  const runStorage = useCallback(async () => {
    patch('storage', { status: 'running' })
    const st = await storageReport()
    patch('storage', {
      status: st.persisted === true ? 'ok' : st.persisted === 'unsupported' ? 'warn' : 'warn',
      detail: [
        ['已持久化', st.persisted === true ? '是' : st.persisted === false ? '否' : '不支持'],
        ['配额', st.quotaMB !== undefined ? `${st.quotaMB} MB` : '—'],
        ['已用', st.usageMB !== undefined ? `${st.usageMB} MB（${st.usagePct ?? 0}%）` : '—'],
      ],
      raw:
        st.persisted === true
          ? undefined
          : '未持久化意味着系统可能在存储紧张时清掉学习记录。靠导出备份兜底。',
    })
  }, [patch])

  const runIdb = useCallback(async () => {
    patch('idb', { status: 'running' })
    const key = '__probe__'
    try {
      const t0 = performance.now()
      const payload = { at: Date.now(), pad: 'x'.repeat(256) }
      await db.kv.put({ key, value: payload })
      const got = await db.kv.get(key)
      await db.kv.delete(key)
      const ms = Math.round(performance.now() - t0)
      const same = (got?.value as typeof payload | undefined)?.at === payload.at
      patch('idb', {
        status: same ? 'ok' : 'bad',
        detail: [
          ['写入+读回+删除', `${ms} ms`],
          ['数据一致', same ? '是' : '否'],
        ],
      })
    } catch (e) {
      patch('idb', {
        status: 'bad',
        detail: [],
        raw: e instanceof Error ? `${e.name}: ${e.message}` : String(e),
      })
    }
  }, [patch])

  const runCors = useCallback(async () => {
    if (!cfg) {
      patch('cors', { status: 'warn', detail: [], raw: '还没有填 API Key' })
      return
    }
    patch('cors', { status: 'running' })
    const t0 = performance.now()
    const r: ProbeResult = await probeChat(cfg, { thinking: false })
    patch('cors', {
      status: r.ok ? 'ok' : r.kind === 'auth' ? 'bad' : 'bad',
      detail: [
        ['耗时', `${Math.round(performance.now() - t0)} ms`],
        ['HTTP', str(r.status)],
        ['响应类型', str(r.responseType)],
        ['返回', str(r.contentPreview)],
        ['错误类型', str(r.kind)],
      ],
      raw: r.ok ? undefined : [r.message, r.bodyHead].filter(Boolean).join('\n'),
    })
  }, [cfg, patch])

  const runStream = useCallback(async () => {
    if (!cfg) {
      patch('stream', { status: 'warn', detail: [], raw: '还没有填 API Key' })
      return
    }
    patch('stream', { status: 'running' })
    const r: StreamProbeResult = await probeStream(cfg, { thinking: false })
    const slow = (r.ttftMs ?? 0) > 4000
    patch('stream', {
      status: r.ok ? (slow ? 'warn' : 'ok') : 'bad',
      detail: [
        ['首字延迟', r.ttftMs !== undefined ? `${r.ttftMs} ms` : '—'],
        ['总耗时', `${r.ms} ms`],
        ['分片数', str(r.chunks)],
        ['字符数', str(r.chars)],
        ['返回', str(r.contentPreview)],
      ],
      raw: r.ok
        ? slow
          ? '首字超过 4 秒，流式体验会很明显地卡'
          : undefined
        : [r.message, r.bodyHead].filter(Boolean).join('\n'),
    })
  }, [cfg, patch])

  const runThinking = useCallback(async () => {
    if (!cfg) {
      patch('thinking', { status: 'warn', detail: [], raw: '还没有填 API Key' })
      return
    }
    patch('thinking', { status: 'running' })
    const off = await probeChat(cfg, { thinking: false })
    const on = await probeChat(cfg, { thinking: true })
    patch('thinking', {
      status: off.ok && on.ok ? 'ok' : 'bad',
      detail: [
        ['非思考模式', `${off.ms} ms`],
        ['思考模式', `${on.ms} ms`],
        ['差额', off.ok && on.ok ? `${on.ms - off.ms} ms` : '—'],
      ],
      raw: off.ok && on.ok ? undefined : (off.message ?? on.message ?? ''),
    })
  }, [cfg, patch])

  useEffect(() => {
    void (async () => {
      const s = await getSettings()
      setCfg({ apiBase: s.apiBase, apiKey: s.apiKey })
      patch('key', {
        status: s.apiKey ? 'ok' : 'bad',
        detail: [
          ['端点', s.apiBase],
          ['Key', s.apiKey ? `${s.apiKey.slice(0, 6)}…（${s.apiKey.length} 字符）` : '未填写'],
          ['教学模型', s.teachModel],
        ],
        raw: s.apiKey ? undefined : '去「我的」填 Key',
      })
      await runEnv()
      await runStorage()
      await runIdb()
    })()
  }, [patch, runEnv, runStorage, runIdb])

  const report = useMemo(() => {
    const lines = [
      '# LearnMate M0 自检报告',
      `时间：${new Date().toISOString()}`,
      '',
      ...rows.map((r) => {
        const d = r.detail.map(([k, v]) => `  ${k}: ${v}`).join('\n')
        return `[${BADGE[r.status].text}] ${r.name}\n${d}${r.raw ? `\n  >> ${r.raw}` : ''}`
      }),
      '',
      dev ? `UA: ${dev.ua}` : '',
    ]
    return lines.join('\n')
  }, [rows, dev])

  const copyReport = async () => {
    try {
      await navigator.clipboard.writeText(report)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  const passCount = rows.filter((r) => r.status === 'ok').length
  const failCount = rows.filter((r) => r.status === 'bad').length

  return (
    <main className="screen">
      <div className="topbar">
        <h1>自检</h1>
        <span className="sub">
          通过 {passCount} · 失败 {failCount}
        </span>
      </div>

      <p className="hint" style={{ marginBottom: 14 }}>
        这些检查决定这个 App 在你这台 iPhone 上能不能用。CORS 与流式是 M0 的硬门槛。
      </p>

      <div className="row" style={{ marginBottom: 14 }}>
        <button className="btn ghost" onClick={() => void runCors()}>
          测 CORS
        </button>
        <button className="btn ghost" onClick={() => void runStream()}>
          测流式
        </button>
      </div>
      <div className="row" style={{ marginBottom: 18 }}>
        <button className="btn ghost" onClick={() => void runThinking()}>
          对比思考模式
        </button>
        <button className="btn ghost" onClick={() => void runEnv().then(runStorage).then(runIdb)}>
          重跑环境
        </button>
      </div>

      {rows.map((r) => (
        <section className="check" key={r.id}>
          <div className="check-head">
            <span className="name">{r.name}</span>
            <span className={`badge ${BADGE[r.status].cls}`}>{BADGE[r.status].text}</span>
          </div>
          {(r.detail.length > 0 || r.raw) && (
            <div className="check-body">
              {r.detail.length > 0 && (
                <dl className="kv">
                  {r.detail.map(([k, v]) => (
                    <div key={k} style={{ display: 'contents' }}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {r.raw && <pre className="raw">{r.raw}</pre>}
            </div>
          )}
        </section>
      ))}

      <button className="btn block" onClick={() => void copyReport()} style={{ marginTop: 6 }}>
        {copied ? '已复制，发给我看' : '复制完整报告'}
      </button>

      <p className="hint" style={{ marginTop: 14 }}>
        提示：真机验收请先把站点添加到主屏幕再打开，否则独立运行与 SW 两项会显示未通过。
      </p>
    </main>
  )
}
