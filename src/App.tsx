import { Suspense, lazy } from 'react'
import { NavLink, Route, Routes } from 'react-router-dom'
import Today from './pages/Today'
import Plan from './pages/Plan'
import Setup from './pages/Setup'
import Assess from './pages/Assess'
import SelfCheck from './pages/SelfCheck'
import Me from './pages/Me'

// 教学页带着 react-markdown + remark-gfm，是最大的依赖。
// 拆出去按需加载，首屏只加载骨架，装在主屏幕后 SW 会把它缓存住。
const Lesson = lazy(() => import('./pages/Lesson'))

const TABS = [
  { to: '/', label: '今日', icon: '◎', end: true },
  { to: '/plan', label: '计划', icon: '☰', end: false },
  { to: '/check', label: '自检', icon: '⌁', end: false },
  { to: '/me', label: '我的', icon: '◍', end: false },
]

export default function App() {
  return (
    <div className="app">
      <Suspense
        fallback={
          <main className="screen">
            <p className="hint">加载中…</p>
          </main>
        }
      >
        <Routes>
          <Route path="/" element={<Today />} />
          <Route path="/plan" element={<Plan />} />
          <Route path="/setup" element={<Setup />} />
          <Route path="/assess" element={<Assess />} />
          <Route path="/lesson" element={<Lesson />} />
          <Route path="/check" element={<SelfCheck />} />
          <Route path="/me" element={<Me />} />
        </Routes>
      </Suspense>

      <nav className="tabbar">
        {TABS.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.end}>
            <span className="ic" aria-hidden>
              {t.icon}
            </span>
            <span>{t.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
