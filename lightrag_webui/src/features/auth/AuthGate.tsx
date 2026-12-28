import { type ReactNode, useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '@/lib/auth'
import { checkAccess } from '@/lib/http'
import { rememberRoute } from '@/lib/returnRoute'
import { AuthScreen } from './AuthScreen'

/** Antes de montar ninguna pantalla se comprueba cómo se entra en este servicio. */
export function AuthGate({ children }: { children: ReactNode }) {
  const { signedIn, mode } = useAuth()
  const { pathname } = useLocation()
  // Un invitado que cierra la sesión vuelve a entrar, si el servicio sigue abierto.
  const checking = mode === 'checking' || (mode === 'guest' && !signedIn)
  useEffect(() => {
    if (checking) checkAccess()
  }, [checking])

  if (checking) return <AuthScreen state="checking" />
  if (mode === 'api-key-only' || mode === 'unknown') {
    return <AuthScreen state={mode} retry={() => useAuth.setState({ mode: 'checking' })} />
  }
  if (!signedIn && pathname !== '/login') return <GoToLogin />
  return children
}

/** Un enlace directo pide entrar primero: se recuerda la página para volver a ella. */
function GoToLogin() {
  const navigate = useNavigate()
  useEffect(() => {
    rememberRoute(window.location.hash.slice(1))
    navigate('/login', { replace: true })
  }, [navigate])
  return null
}
