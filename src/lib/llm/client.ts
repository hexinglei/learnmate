/**
 * 唯一的模型调用出口。
 *
 * 设计约束（PLAN.md §4.3）：所有 fetch 都收敛在这个文件里，
 * 这样将来若 CORS 失效需要改走 Worker 代理，只改这里，不动业务代码。
 */

export type ChatRole = 'system' | 'user' | 'assistant'

export interface ChatMessage {
  role: ChatRole
  content: string
}

export interface LLMConfig {
  apiBase: string
  apiKey: string
}

export interface LLMCallOptions {
  model?: string
  /** false => thinking: disabled，显著降低首字延迟 */
  thinking?: boolean
  reasoningEffort?: 'low' | 'high' | 'max'
  temperature?: number
  /** 要求 JSON 输出，必须同时用 system 提示模型输出 JSON */
  json?: boolean
  maxTokens?: number
  signal?: AbortSignal
}

export type LLMErrorKind =
  | 'no-key'
  | 'cors'
  | 'auth'
  | 'rate'
  | 'http'
  | 'network'
  | 'abort'
  | 'format'

export class LLMError extends Error {
  kind: LLMErrorKind
  status?: number
  body?: string

  constructor(kind: LLMErrorKind, message: string, extra?: { status?: number; body?: string }) {
    super(message)
    this.name = 'LLMError'
    this.kind = kind
    this.status = extra?.status
    this.body = extra?.body
  }
}

export interface LLMResult {
  content: string
  reasoning: string
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number }
  ms: number
  responseType: string
}

export interface StreamDelta {
  content: string
  reasoning: string
}

const DEFAULT_MODEL = 'deepseek-flash'

export function endpoint(apiBase: string): string {
  return `${apiBase.replace(/\/+$/, '')}/chat/completions`
}

function buildBody(
  messages: ChatMessage[],
  o: LLMCallOptions,
  stream: boolean,
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: o.model ?? DEFAULT_MODEL,
    messages,
    stream,
  }
  if (o.thinking === false) {
    body.thinking = { type: 'disabled' }
  } else if (o.thinking === true) {
    body.thinking = { type: 'enabled' }
    if (o.reasoningEffort) body.reasoning_effort = o.reasoningEffort
  }
  // 思考模式下 temperature 无效，仅在非思考模式传
  if (o.thinking === false && o.temperature !== undefined) {
    body.temperature = o.temperature
  }
  if (o.json) {
    body.response_format = { type: 'json_object' }
  }
  if (o.maxTokens) body.max_tokens = o.maxTokens
  return body
}

/** 把 fetch 层异常翻译成可操作的错误类型 */
function classifyFetchError(e: unknown): LLMError {
  const name = (e as { name?: string })?.name ?? ''
  const msg = (e as Error)?.message ?? String(e)
  if (name === 'AbortError') return new LLMError('abort', '请求已取消')
  // Safari: "Load failed"；Chrome/Firefox: "Failed to fetch"
  if (/Load failed|Failed to fetch|NetworkError|网络连接已中断/i.test(msg)) {
    return navigator.onLine
      ? new LLMError('cors', `请求被拦截，可能是 CORS 或证书问题：${msg}`)
      : new LLMError('network', '设备当前离线')
  }
  return new LLMError('network', msg)
}

async function toError(res: Response): Promise<LLMError> {
  let body = ''
  try {
    body = (await res.text()).slice(0, 800)
  } catch {
    /* 忽略 */
  }
  if (res.status === 401 || res.status === 403) {
    return new LLMError('auth', `Key 无效或无权限（HTTP ${res.status}）`, { status: res.status, body })
  }
  if (res.status === 429) {
    return new LLMError('rate', '触发限流（HTTP 429）', { status: res.status, body })
  }
  return new LLMError('http', `HTTP ${res.status}`, { status: res.status, body })
}

/** 解析 SSE：兼容 \r\n，返回 data 负载字符串 */
async function* ssePayloads(res: Response): AsyncGenerator<string> {
  if (!res.body) throw new LLMError('format', '响应没有 body，无法流式读取')
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buf += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')
      let idx = buf.indexOf('\n\n')
      while (idx >= 0) {
        const block = buf.slice(0, idx)
        buf = buf.slice(idx + 2)
        for (const line of block.split('\n')) {
          const t = line.trim()
          if (t.startsWith('data:')) yield t.slice(5).trim()
        }
        idx = buf.indexOf('\n\n')
      }
    }
    // 收尾残块
    for (const line of buf.split('\n')) {
      const t = line.trim()
      if (t.startsWith('data:')) yield t.slice(5).trim()
    }
  } finally {
    try {
      reader.releaseLock()
    } catch {
      /* 忽略 */
    }
  }
}

/* ─────────────── 正式调用 ─────────────── */

export async function chatOnce(
  cfg: LLMConfig,
  messages: ChatMessage[],
  o: LLMCallOptions = {},
): Promise<LLMResult> {
  if (!cfg.apiKey) throw new LLMError('no-key', '还没有填 API Key')
  const started = performance.now()
  let res: Response
  try {
    res = await fetch(endpoint(cfg.apiBase), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify(buildBody(messages, o, false)),
      signal: o.signal,
    })
  } catch (e) {
    throw classifyFetchError(e)
  }
  if (!res.ok) throw await toError(res)
  const json = (await res.json()) as {
    choices?: { message?: { content?: string; reasoning_content?: string } }[]
    usage?: LLMResult['usage']
  }
  const msg = json.choices?.[0]?.message
  if (!msg) throw new LLMError('format', '响应里没有 choices[0].message')
  return {
    content: msg.content ?? '',
    reasoning: msg.reasoning_content ?? '',
    usage: json.usage,
    ms: Math.round(performance.now() - started),
    responseType: res.type,
  }
}

export async function* streamChat(
  cfg: LLMConfig,
  messages: ChatMessage[],
  o: LLMCallOptions = {},
): AsyncGenerator<StreamDelta> {
  if (!cfg.apiKey) throw new LLMError('no-key', '还没有填 API Key')
  let res: Response
  try {
    res = await fetch(endpoint(cfg.apiBase), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify(buildBody(messages, o, true)),
      signal: o.signal,
    })
  } catch (e) {
    throw classifyFetchError(e)
  }
  if (!res.ok) throw await toError(res)

  for await (const payload of ssePayloads(res)) {
    if (payload === '[DONE]') return
    let json: {
      choices?: { delta?: { content?: string; reasoning_content?: string } }[]
    }
    try {
      json = JSON.parse(payload)
    } catch {
      continue
    }
    const d = json.choices?.[0]?.delta
    if (!d) continue
    const content = d.content ?? ''
    const reasoning = d.reasoning_content ?? ''
    if (content || reasoning) yield { content, reasoning }
  }
}

/* ─────────────── 诊断探针（M0 用） ─────────────── */

export interface ProbeResult {
  ok: boolean
  status?: number
  responseType?: string
  ms: number
  kind?: LLMErrorKind
  message?: string
  bodyHead?: string
  contentPreview?: string
}

/** 非流式最小请求：验证 key + CORS 是否真的通 */
export async function probeChat(
  cfg: LLMConfig,
  opts: { model?: string; thinking?: boolean } = {},
): Promise<ProbeResult> {
  const started = performance.now()
  try {
    const r = await chatOnce(
      cfg,
      [
        { role: 'system', content: 'Reply with exactly: OK' },
        { role: 'user', content: 'ping' },
      ],
      { model: opts.model, thinking: opts.thinking ?? false, maxTokens: 16 },
    )
    return {
      ok: true,
      ms: r.ms,
      responseType: r.responseType,
      contentPreview: r.content.trim().slice(0, 120),
    }
  } catch (e) {
    const err = e instanceof LLMError ? e : new LLMError('network', String(e))
    return {
      ok: false,
      ms: Math.round(performance.now() - started),
      kind: err.kind,
      message: err.message,
      status: err.status,
      bodyHead: err.body?.slice(0, 300),
    }
  }
}

export interface StreamProbeResult extends ProbeResult {
  ttftMs?: number
  chunks?: number
  chars?: number
}

/** 流式探针：iOS Safari 上 SSE 是否可用、首字延迟多少 */
export async function probeStream(
  cfg: LLMConfig,
  opts: { model?: string; thinking?: boolean } = {},
): Promise<StreamProbeResult> {
  const started = performance.now()
  let ttftMs: number | undefined
  let chunks = 0
  let chars = 0
  let acc = ''
  try {
    for await (const d of streamChat(
      cfg,
      [
        { role: 'system', content: 'You are a terse English tutor.' },
        { role: 'user', content: 'Give me 2 short English sentences about code review.' },
      ],
      { model: opts.model, thinking: opts.thinking ?? false, maxTokens: 120 },
    )) {
      chunks += 1
      if (ttftMs === undefined) ttftMs = Math.round(performance.now() - started)
      chars += d.content.length
      acc += d.content
    }
    return {
      ok: chars > 0,
      ms: Math.round(performance.now() - started),
      ttftMs,
      chunks,
      chars,
      contentPreview: acc.trim().slice(0, 200),
      message: chars > 0 ? undefined : '连接成功但没收到任何内容',
    }
  } catch (e) {
    const err = e instanceof LLMError ? e : new LLMError('network', String(e))
    return {
      ok: false,
      ms: Math.round(performance.now() - started),
      ttftMs,
      chunks,
      chars,
      kind: err.kind,
      message: err.message,
      status: err.status,
      bodyHead: err.body?.slice(0, 300),
    }
  }
}
