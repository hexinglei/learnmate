/**
 * 平台环境探测：只读，无副作用。
 * 这些判断直接对应 PLAN.md §3 的 iOS PWA 硬约束。
 */

export function isIOS(): boolean {
  const ua = navigator.userAgent
  // iPadOS 13+ 会伪装成 Macintosh，用触摸点数区分
  const iPadAsMac = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1
  return /iPhone|iPad|iPod/.test(ua) || iPadAsMac
}

/** 是否以「添加到主屏幕」的独立 App 形态运行 */
export function isStandalone(): boolean {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone
  if (iosStandalone === true) return true
  return window.matchMedia?.('(display-mode: standalone)').matches ?? false
}

export async function swRegistrations(): Promise<number> {
  if (!('serviceWorker' in navigator)) return 0
  const regs = await navigator.serviceWorker.getRegistrations()
  return regs.length
}

export interface StorageReport {
  persistSupported: boolean
  persisted: boolean | 'unsupported'
  quotaMB?: number
  usageMB?: number
  usagePct?: number
  detail?: string
}

export async function storageReport(): Promise<StorageReport> {
  const s = navigator.storage as StorageManager | undefined
  if (!s) {
    return { persistSupported: false, persisted: 'unsupported', detail: 'navigator.storage 不存在' }
  }
  let persisted: boolean | 'unsupported' = 'unsupported'
  try {
    if (typeof s.persisted === 'function') {
      const already = await s.persisted()
      persisted = already ? true : typeof s.persist === 'function' ? await s.persist() : false
    }
  } catch (e) {
    persisted = 'unsupported'
  }
  let quotaMB: number | undefined
  let usageMB: number | undefined
  let usagePct: number | undefined
  try {
    if (typeof s.estimate === 'function') {
      const est = await s.estimate()
      if (est.quota) quotaMB = +(est.quota / 1048576).toFixed(1)
      if (est.usage !== undefined) usageMB = +(est.usage / 1048576).toFixed(2)
      if (est.quota && est.usage !== undefined) {
        usagePct = +((est.usage / est.quota) * 100).toFixed(3)
      }
    }
  } catch {
    /* 忽略 */
  }
  return { persistSupported: true, persisted, quotaMB, usageMB, usagePct }
}

export interface DeviceReport {
  ua: string
  ios: boolean
  standalone: boolean
  displayMode: string
  viewport: string
  dpr: number
  screen: string
  safeArea: { top: number; bottom: number; left: number; right: number }
  timezone: string
  online: boolean
  swRegistered: number
  language: string
}

function px(v: string): number {
  const n = parseFloat(v)
  return Number.isFinite(n) ? n : 0
}

export async function deviceReport(): Promise<DeviceReport> {
  const cs = getComputedStyle(document.documentElement)
  return {
    ua: navigator.userAgent,
    ios: isIOS(),
    standalone: isStandalone(),
    displayMode: window.matchMedia?.('(display-mode: standalone)').matches ? 'standalone' : 'browser',
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    dpr: window.devicePixelRatio,
    screen: `${screen.width}x${screen.height}`,
    safeArea: {
      top: px(cs.getPropertyValue('--sat')),
      bottom: px(cs.getPropertyValue('--sab')),
      left: px(cs.getPropertyValue('--sal')),
      right: px(cs.getPropertyValue('--sar')),
    },
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    online: navigator.onLine,
    swRegistered: await swRegistrations(),
    language: navigator.language,
  }
}
