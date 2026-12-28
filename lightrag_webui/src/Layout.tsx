import { lazy, Suspense, useEffect, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { Header } from '@/components/Header'
import { Toasts } from '@/components/ui'
import { api } from '@/lib/api'
import { setupSkipped } from '@/lib/setup'
import { useApp } from '@/lib/store'
import type { SetupStatus } from '@/lib/types'

// Cada pantalla se descarga al abrirla.
const GraphPage = lazy(() => import('@/pages/Graph'))
const DocumentsPage = lazy(() => import('@/pages/Documents'))
const QueryPage = lazy(() => import('@/pages/Query'))
const SettingsPage = lazy(() => import('@/pages/Settings'))
const ApiPage = lazy(() => import('@/pages/Api'))
const StatusPage = lazy(() => import('@/pages/Status'))
const SetupPage = lazy(() => import('@/pages/Setup'))

function Loading() {
  return (
    <div className="inline muted" style={{ padding: 32 }}>
      <Loader2 size={18} className="spin" />
      Cargando…
    </div>
  )
}

/** La aplicación una vez dentro: cabecera, pantalla y avisos. Sin configurar, empieza por los primeros pasos. */
export function Layout() {
  const epoch = useApp((s) => s.epoch)
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [setup, setSetup] = useState<SetupStatus | null>(null)

  useEffect(() => {
    useApp.getState().dismissSeen()
  }, [pathname])
  useEffect(() => {
    const configuring = pathname.startsWith('/configurar') || pathname.startsWith('/ajustes')
    api
      .setup()
      .then((status) => {
        setSetup(status)
        if (status.needs_setup && !setupSkipped() && !configuring) navigate('/configurar')
      })
      .catch(() => setSetup(null))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [epoch])

  return (
    <div className="gr">
      <Header minimal={pathname.startsWith('/configurar')} setup={setup} />
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<GraphPage setup={setup} />} />
          <Route path="/documentos" element={<DocumentsPage />} />
          <Route path="/consulta" element={<QueryPage />} />
          <Route path="/ajustes/*" element={<SettingsPage />} />
          <Route path="/api/*" element={<ApiPage />} />
          <Route path="/estado" element={<StatusPage />} />
          <Route path="/configurar" element={<SetupPage status={setup} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      <Toasts />
    </div>
  )
}
