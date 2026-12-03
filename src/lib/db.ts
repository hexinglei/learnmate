import Dexie, { type Table } from 'dexie'

/* ─────────── 类型 ─────────── */

export type GoalKind = 'exam' | 'work_daily' | 'travel' | 'general'
export type PersonaLevel = 0 | 1 | 2

export interface Profile {
  id: string // 单例 'me'
  goalKind: GoalKind
  goalText: string
  deadline?: string
  acceptance?: string
  dailyMinutes: number
  cefrSelf?: string
  cefrMeasured?: string
  cefrCurrent?: string
  personaLevel: PersonaLevel
  profileNote?: string // 滚动档案摘要
  createdAt: number
  updatedAt: number
}

export interface Settings {
  id: string // 单例 'main'
  apiBase: string
  apiKey: string
  teachModel: string
  judgeModel: string
  planModel: string
  lastBackupAt?: number
  backupRemindDays: number
}

export interface Unit {
  id: string
  domain: 'grammar' | 'scene' | 'phrase' | 'listening'
  title: string
  cefr: string
  dependsOn: string[]
  estMinutes: number
  source: { label: string; url?: string }
  content?: string // markdown 讲义
}

export interface Card {
  id: string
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

export interface Plan {
  id: string
  weekStart: string // YYYY-MM-DD
  unitIds: string[]
  rationale?: string
  status: 'active' | 'done' | 'replaced'
}

export type SessionPhase = 'review' | 'teach' | 'homework' | 'settle'

export interface Session {
  id: string
  date: string
  phase: SessionPhase
  unitIds: string[]
  status: 'pending' | 'done' | 'skipped'
  minutes?: number
}

export type QuestionType = 'fill' | 'choice' | 'translate' | 'rewrite' | 'reply'

export interface Attempt {
  id: string
  date: string
  unitId: string
  cardId?: string
  type: QuestionType
  prompt: string
  answer: string
  score?: number
  verdict?: 'ok' | 'partial' | 'bad'
  errorTags: string[]
  feedback?: string
  refAnswer?: string
}

export interface ErrorStat {
  tag: string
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

export interface LedgerEntry {
  date: string
  status: 'done' | 'partial' | 'missed'
  debtMinutes: number
  streak: number
}

/* ─────────── DB ─────────── */

export class LearnMateDB extends Dexie {
  profile!: Table<Profile, string>
  settings!: Table<Settings, string>
  units!: Table<Unit, string>
  cards!: Table<Card, string>
  plans!: Table<Plan, string>
  sessions!: Table<Session, string>
  attempts!: Table<Attempt, string>
  errorStats!: Table<ErrorStat, string>
  messages!: Table<Message, string>
  ledger!: Table<LedgerEntry, string>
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
  }
}

export const db = new LearnMateDB()

export const SETTINGS_ID = 'main'
export const PROFILE_ID = 'me'

export const DEFAULT_SETTINGS: Settings = {
  id: SETTINGS_ID,
  apiBase: 'https://api.deepseek.com',
  apiKey: '',
  teachModel: 'deepseek-flash',
  judgeModel: 'deepseek-flash',
  planModel: 'deepseek-flash',
  backupRemindDays: 7,
}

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

export async function getProfile(): Promise<Profile | undefined> {
  return db.profile.get(PROFILE_ID)
}

export async function putProfile(patch: Partial<Profile>): Promise<Profile> {
  const now = Date.now()
  const existing = await getProfile()
  const base: Profile = existing ?? {
    id: PROFILE_ID,
    goalKind: 'work_daily',
    goalText: '',
    dailyMinutes: 30,
    personaLevel: 1,
    createdAt: now,
    updatedAt: now,
  }
  const next: Profile = { ...base, ...patch, id: PROFILE_ID, updatedAt: now }
  await db.profile.put(next)
  return next
}

export function todayKey(d = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
