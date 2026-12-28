/** La sesión de esta interfaz: quién ha entrado, con qué token y cómo se entra en este servicio. */
import { create } from 'zustand'
import { clearHistory } from './queryHistory'
import { rememberExpiredSession } from './returnRoute'
import { local, tab } from './storage'
import { isExpired, readClaims } from './token'

const TOKEN = 'LIGHTRAG-API-TOKEN'
const LAST_USER = 'LIGHTRAG-PREVIOUS-USER'

/**
 * Cómo se entra: con una cuenta, como invitado porque el servicio está abierto, o de ninguna forma
 * porque solo hay una clave de API. `unknown` es que el servidor no lo ha dicho.
 */
export type AccessMode = 'checking' | 'account' | 'guest' | 'api-key-only' | 'unknown'

/** Respuesta de GET /auth-status. */
export type AuthStatus = {
  auth_configured: boolean
  api_key_configured?: boolean
  /** token de invitado, solo si el servicio está abierto */
  access_token?: string
  webui_title?: string | null
}

export function accessMode(status: AuthStatus): AccessMode {
  if (status.auth_configured) return 'account'
  if (status.api_key_configured === true) return 'api-key-only'
  return status.api_key_configured === false && status.access_token ? 'guest' : 'unknown'
}

type Session = { signedIn: boolean; guest: boolean; user: string | null }

const NO_SESSION: Session = { signedIn: false, guest: false, user: null }

/** El token guardado, si todavía sirve. Uno caducado o roto se borra antes de enseñar nada. */
function restore(): Session {
  const token = readToken()
  if (!token) return NO_SESSION
  const claims = readClaims(token)
  if (!claims || isExpired(claims)) {
    local.remove(TOKEN)
    return NO_SESSION
  }
  return { signedIn: true, guest: claims.role === 'guest', user: claims.sub ?? null }
}

export function readToken() {
  return local.get(TOKEN)
}

export const useAuth = create<Session & { mode: AccessMode }>(() => ({
  ...restore(),
  mode: 'checking'
}))

/** Entra con un token recién dado por el servidor. */
export function startSession(token: string) {
  const claims = readClaims(token)
  const user = claims?.sub ?? 'guest'
  // Otra persona en el mismo navegador no puede ver lo que preguntó la anterior.
  if (local.get(LAST_USER) !== user) clearHistory()
  local.set(LAST_USER, user)
  local.set(TOKEN, token)
  useAuth.setState({ signedIn: true, guest: claims?.role === 'guest', user })
}

/** El servidor alarga la sesión mandando un token nuevo de la misma persona. */
export const renewToken = (token: string) => local.set(TOKEN, token)

export function endSession() {
  local.remove(TOKEN)
  useAuth.setState(NO_SESSION)
}

/**
 * Cierra la sesión y va a la pantalla de acceso. Con `expired`, la sesión terminó sola: allí se avisa
 * y, al volver a entrar, se vuelve a la misma página.
 */
export function signOut({ expired = false } = {}) {
  // Una página manda varias peticiones a la vez: el primer rechazo ya lo ha hecho todo.
  if (expired && !useAuth.getState().signedIn) return
  const route = window.location.hash.slice(1)
  tab.clear()
  endSession()
  if (expired) rememberExpiredSession(route)
  window.location.hash = '/login'
}

// Entrar o salir en una pestaña vale para todas.
window.addEventListener('storage', (event) => {
  if (event.key === TOKEN) useAuth.setState(restore())
})
