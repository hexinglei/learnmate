import { Suspense, lazy } from 'react'
import { NavLink, Route, Routes } from 'react-router-dom'
import Today from './pages/Today'
import Setup from './pages/Setup'
import Assess from './pages/Assess'
import Plan from './pages/Plan'
import Review from './pages/Review'
import SelfCheck from './pages/SelfCheck'
import Me from './pages/Me'

// 教学页带 react-markdown + remark-gfm，是最大的依赖，按需加载。
const Lesson = lazy(() => import('./pages/Lesson'))

const TABS = [
  { to: '/', label: '今日', icon: '◎', end: true },
  { to: '/setup', label: '新线', icon: '＋', end: false },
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
          <Route path="/setup" element={<Setup />} />
          <Route path="/assess/:trackId" element={<Assess />} />
          <Route path="/plan/:trackId" element={<Plan />} />
          <Route path="/review/:trackId" element={<Review />} />
          <Route path="/lesson/:trackId" element={<Lesson />} />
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
