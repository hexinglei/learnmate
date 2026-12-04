/*
 * LearnMate Service Worker
 *
 * 两种策略，按请求类型分开：
 *
 *   1. 导航请求（打开 App / 刷新页面）→ 网络优先
 *      这是关键。之前一律「缓存优先」，导致发版后第一次打开看到的是旧版，
 *      而且用户完全无感——只有再打开一次才会更新。导航请求必须网络优先。
 *
 *   2. 静态资源（带 hash 的 js/css、图标）→ 缓存优先 + 后台更新
 *      hash 变了文件名就变，所以缓存永远不会拿错版本。
 *
 * 明确不处理：非 GET 请求、跨源请求（DeepSeek API 永远直连，不进缓存）。
 *
 * 缓存名带版本号，改版时递增即可让旧缓存整体作废。
 */

const CACHE = 'learnmate-v2'

const PRECACHE = ['/', '/index.html', '/manifest.webmanifest', '/icon-192.png', '/apple-touch-icon.png']

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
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

function isNavigation(req) {
  if (req.mode === 'navigate') return true
  const accept = req.headers.get('accept') || ''
  return accept.includes('text/html')
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return

  let url
  try {
    url = new URL(req.url)
  } catch {
    return
  }
  if (url.origin !== self.location.origin) return

  // ── 1. 导航：网络优先，失败才回落缓存 ──
  if (isNavigation(req)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE)
        try {
          const fresh = await fetch(req)
          if (fresh && fresh.status === 200) {
            cache.put('/index.html', fresh.clone()).catch(() => {})
            cache.put(req, fresh.clone()).catch(() => {})
          }
          return fresh
        } catch {
          const cached = (await cache.match(req)) || (await cache.match('/index.html'))
          return (
            cached ??
            new Response('离线且没有缓存', {
              status: 503,
              statusText: 'Offline',
              headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            })
          )
        }
      })(),
    )
    return
  }

  // ── 2. 静态资源：缓存优先 + 后台更新 ──
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE)
      const cached = await cache.match(req)
      const network = fetch(req).then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          cache.put(req, res.clone()).catch(() => {})
        }
        return res
      })

      if (cached) {
        network.catch(() => {})
        return cached
      }

      try {
        return await network
      } catch {
        return new Response('离线且未缓存', {
          status: 503,
          statusText: 'Offline',
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        })
      }
    })(),
  )
})
