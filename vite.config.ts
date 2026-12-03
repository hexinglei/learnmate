import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * 不用 vite-plugin-pwa：它的 Workbox 依赖树在当前 pnpm 环境里解析出错
 * （path-scurry 要 lru-cache@11，被提升成了 @5），而我们需要的能力很小——
 * 只缓存同源静态资源，**从不通向模型接口**。手写 SW 更可控，也更好调试。
 * 见 public/sw.js。
 */
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
  },
  build: {
    target: 'es2022',
  },
})
