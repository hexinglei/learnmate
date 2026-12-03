/*
 * LearnMate Service Worker
 *
 * 策略：同源 GET 一律「缓存优先 + 后台更新」（stale-while-revalidate）。
 * 明确不处理：
 *   - 非 GET 请求
 *   - 跨源请求（DeepSeek 的 API 永远直连，不进缓存）
 *
 * 缓存名带版本号，改版时递增即可让旧缓存整体作废。
 */

const CACHE = 'learnmate-v1'

const PRECACHE = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icon-192.png',
  '/apple-touch-icon.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      // 单个失败不应让整个安装失败
      await Promise.all(
        PRECACHE.map((url) => cache.add(new Request(url, { cache: 'reload' })).catch(() => {})),
      )
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return

  let url
  try {
    url = new URL(req.url)
  } catch {
    return
  }
  // 跨源（含 api.deepseek.com）一律不接管
  if (url.origin !== self.location.origin) return

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE)
      const cached = await cache.match(req, { ignoreSearch: req.mode === 'navigate' })

      const network = fetch(req).then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          cache.put(req, res.clone()).catch(() => {})
        }
        return res
      })

      if (cached) {
        // 先给缓存，后台更新
        network.catch(() => {})
        return cached
      }

      try {
        return await network
      } catch {
        if (req.mode === 'navigate') {
          const shell = await cache.match('/index.html')
          if (shell) return shell
        }
        return new Response('离线且未缓存', {
          status: 503,
          statusText: 'Offline',
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        })
      }
    })(),
  )
})
