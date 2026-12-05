import Dexie, { type Table } from 'dexie'

/* ─────────── 类型 ─────────── */

export type PersonaLevel = 0 | 1 | 2

export type QuestionType = 'choice' | 'fill' | 'translate' | 'rewrite' | 'reply' | 'task'

export interface Settings {
  id: string // 单例 'main'，全局共享
  apiBase: string
  apiKey: string
  teachModel: string
  judgeModel: string
  planModel: string
  lastBackupAt?: number
  backupRemindDays: number
}

/** 一条学习线 = 一个科目 + 一套目标。可多条并行。 */
export interface Track {
  id: string
  subjectId: string
  goalKind: string
  goalText: string
  acceptance?: string
  deadline?: string
  dailyMinutes: number
  personaLevel: PersonaLevel
  levelMeasured?: string
  levelCurrent?: string
  status: 'active' | 'paused' | 'done'
  createdAt: number
  updatedAt: number
}

/** 单元进度：队列游标的唯一依据，不再按日期排期 */
export interface UnitProgress {
  id: string // `${trackId}:${unitId}`
  trackId: string
  unitId: string
  status: 'pending' | 'done'
  doneAt?: number
  minutesSpent?: number
}

/** 学习记录：只记录发生了什么，不决定该学什么 */
export interface StudyLog {
  id: string
  trackId: string
  date: string // YYYY-MM-DD
  unitIds: string[]
  minutes: number
  correctRate: number
  settled: boolean
  createdAt: number
}

export interface Plan {
  id: string // = trackId（每条线一份活跃队列）
  trackId: string
  unitIds: string[]
  rationale: string
  capLevel: string
  status: 'active' | 'replaced'
  createdAt: number
}

export interface Card {
  id: string
  trackId: string
  unitId: string
  front: string
  back: string
  note?: string
  source?: { label: string; url?: string }
  due: number
  interval: number
  ease: number
  reps: number
  lapses: number
}

export interface Attempt {
  id: string
  trackId: string
  date: string
  unitId: string
  cardId?: string
  type: QuestionType
  prompt: string
  /** 学员答案。choice 题存选项文本，便于复盘时直接阅读 */
  answer: string
  score?: number
  verdict?: 'ok' | 'partial' | 'bad'
  errorTags: string[]
  feedback?: string
  refAnswer?: string
  createdAt?: number
}

/**
 * 错题画像，按学习线隔离。
 *
 * ⚠️ 主键必须是 `tag`，值形如 `${trackId}::${label}`。
 * Dexie 不支持修改已有表的主键（会抛 UpgradeError），所以不能把它改名叫 key。
 */
export interface ErrorStat {
  tag: string
  trackId: string
  /** 原始标签，用于展示 */
  label: string
  count: number
  lastAt: number
  sampleAttemptIds: string[]
}

export interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: number
  savedAsCardId?: string
}

/* ─────────── DB ─────────── */

export class LearnMateDB extends Dexie {
  tracks!: Table<Track, string>
  unitProgress!: Table<UnitProgress, string>
  studyLogs!: Table<StudyLog, string>
  plans!: Table<Plan, string>
  cards!: Table<Card, string>
  attempts!: Table<Attempt, string>
  errorStats!: Table<ErrorStat, string>
  messages!: Table<Message, string>
  settings!: Table<Settings, string>
  kv!: Table<{ key: string; value: unknown }, string>

  constructor() {
    super('learnmate')

    this.version(1).stores({
      profile: 'id',
      settings: 'id',
      units: 'id, domain, cefr, *dependsOn',
      cards: 'id, unitId, due',
      plans: 'id, weekStart',
      sessions: 'id, date, phase',
      attempts: 'id, date, unitId, *errorTags',
      errorStats: 'tag',
      messages: 'id, createdAt',
      ledger: 'date',
      kv: 'key',
    })

    this.version(2)
      .stores({
        tracks: 'id, subjectId, status',
        unitProgress: 'id, trackId, unitId, status',
        studyLogs: 'id, trackId, date',
        plans: 'id, trackId, status',
        cards: 'id, trackId, unitId, due',
        attempts: 'id, trackId, date, unitId, *errorTags',
        errorStats: 'tag, trackId',
        settings: 'id',
        messages: 'id, createdAt',
        kv: 'key',
        // 旧表保留（不再使用，但不删以免丢数据）
        profile: 'id',
        units: 'id',
        sessions: 'id, date',
        ledger: 'date',
      })
      .upgrade(async (tx) => {
        const trackId = 't-english'
        const now = Date.now()

        // 每一步单独兜错：任何一步失败都不应该让整个升级事务中止，
        // 否则数据库打不开，App 会永远卡在「读取中」。
        const safe = async (label: string, fn: () => Promise<void>) => {
          try {
            await fn()
          } catch (e) {
            console.warn(`[migrate] ${label} 失败，已跳过`, e)
          }
        }

        const profile = await tx.table('profile').get('me').catch(() => undefined)

        await safe('profile -> track', async () => {
          if (!profile) return
          await tx.table('tracks').put({
            id: trackId,
            subjectId: 'english',
            goalKind: profile.goalKind ?? 'work_daily',
            goalText: profile.goalText ?? '英语',
            acceptance: profile.acceptance,
            deadline: profile.deadline,
            dailyMinutes: profile.dailyMinutes ?? 30,
            personaLevel: profile.personaLevel ?? 1,
            levelMeasured: profile.cefrMeasured,
            levelCurrent: profile.cefrCurrent,
            status: 'active',
            createdAt: profile.createdAt ?? now,
            updatedAt: profile.updatedAt ?? now,
          })
        })

        await safe('cards.trackId', async () => {
          for (const c of await tx.table('cards').toArray()) {
            if (!c.trackId) await tx.table('cards').put({ ...c, trackId })
          }
        })

        await safe('sessions -> unitProgress', async () => {
          for (const s of await tx.table('sessions').toArray()) {
            if (s.status !== 'done') continue
            for (const uid of s.unitIds ?? []) {
              await tx.table('unitProgress').put({
                id: `${trackId}:${uid}`,
                trackId,
                unitId: uid,
                status: 'done',
                doneAt: now,
              })
            }
          }
        })

        await safe('plans.trackId', async () => {
          for (const pl of await tx.table('plans').toArray()) {
            await tx.table('plans').put({
              id: trackId,
              trackId,
              unitIds: pl.unitIds ?? [],
              rationale: pl.rationale ?? '',
              capLevel: profile?.cefrMeasured ?? 'B1',
              status: 'active',
              createdAt: now,
            })
          }
        })

        await safe('attempts.trackId', async () => {
          for (const a of await tx.table('attempts').toArray()) {
            if (!a.trackId) await tx.table('attempts').put({ ...a, trackId })
          }
        })

        await safe('errorStats 重键', async () => {
          const olds = await tx.table('errorStats').toArray()
          await tx.table('errorStats').clear()
          for (const e of olds) {
            if (!e.tag) continue
            // 主键仍叫 tag，值是命名空间化的 key
            await tx.table('errorStats').put({
              tag: `${trackId}::${e.tag}`,
              trackId,
              label: e.tag,
              count: e.count ?? 0,
              lastAt: e.lastAt ?? now,
              sampleAttemptIds: e.sampleAttemptIds ?? [],
            })
          }
        })
      })
  }
}

export const db = new LearnMateDB()

export const SETTINGS_ID = 'main'

export const DEFAULT_SETTINGS: Settings = {
  id: SETTINGS_ID,
  apiBase: 'https://api.deepseek.com',
  apiKey: '',
  teachModel: 'deepseek-flash',
  judgeModel: 'deepseek-flash',
  planModel: 'deepseek-flash',
  backupRemindDays: 7,
}

export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

export function todayKey(d = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function shiftDay(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  dt.setDate(dt.getDate() + delta)
  return todayKey(dt)
}

/* ─────────── 设置（全局） ─────────── */

export async function getSettings(): Promise<Settings> {
  const existing = await db.settings.get(SETTINGS_ID)
  if (existing) return { ...DEFAULT_SETTINGS, ...existing }
  await db.settings.put(DEFAULT_SETTINGS)
  return { ...DEFAULT_SETTINGS }
}

export async function saveSettings(patch: Partial<Settings>): Promise<void> {
  const base = await getSettings()
  await db.settings.put({ ...base, ...patch, id: SETTINGS_ID })
}

/* ─────────── 学习线 ─────────── */

export async function activeTracks(): Promise<Track[]> {
  const all = await db.tracks.toArray()
  return all.filter((t) => t.status === 'active').sort((a, b) => a.createdAt - b.createdAt)
}

export async function getTrack(id: string): Promise<Track | undefined> {
  return db.tracks.get(id)
}

export async function putTrack(patch: Partial<Track> & { id: string }): Promise<Track> {
  const now = Date.now()
  const existing = await db.tracks.get(patch.id)
  const base: Track = existing ?? {
    id: patch.id,
    subjectId: 'english',
    goalKind: 'work_daily',
    goalText: '',
    dailyMinutes: 30,
    personaLevel: 1,
    status: 'active',
    createdAt: now,
    updatedAt: now,
  }
  const next: Track = { ...base, ...patch, updatedAt: now }
  await db.tracks.put(next)
  return next
}
