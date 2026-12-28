import { useLayoutEffect } from 'react'
import { HashRouter, Route, Routes } from 'react-router-dom'
import { AuthGate } from '@/features/auth/AuthGate'
import { useApp } from '@/lib/store'
import LoginPage from '@/pages/Login'
import { Layout } from './Layout'

export function App() {
  const theme = useApp((s) => s.theme)
  useLayoutEffect(() => {
    document.documentElement.dataset.grTheme = theme
  }, [theme])
  return (
    <HashRouter>
      <AuthGate>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/*" element={<Layout />} />
        </Routes>
      </AuthGate>
    </HashRouter>
  )
}
