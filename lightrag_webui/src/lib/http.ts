/** Cliente HTTP: pone el token y el workspace en cada petición y renueva o cierra la sesión según la respuesta. */
import axios, { type AxiosError } from 'axios'
import {
  type AccessMode,
  type AuthStatus,
  accessMode,
  endSession,
  readToken,
  renewToken,
  signOut,
  startSession,
  useAuth
} from './auth'
import { apiPrefix } from './config'
import { useApp } from './store'

declare module 'axios' {
  interface AxiosRequestConfig {
    /** Peticiones para entrar: van sin token y su rechazo no cierra ninguna sesión. */
    anonymous?: boolean
    /** Ya se ha repetido con un token nuevo. */
    retried?: boolean
  }
}

/** El servidor ha respondido con un error. `errText` lo convierte en el texto que se enseña. */
export class HttpError extends Error {
  readonly status: number
  readonly data?: unknown

  constructor(status: number, data?: unknown) {
    super(`HTTP ${status}`)
    this.name = 'HttpError'
    this.status = status
    this.data = data
  }
}

export const http = axios.create({ baseURL: apiPrefix })

/** Token y workspace, también para lo que se pide con fetch. */
export function sessionHeaders(): Record<string, string> {
  const token = readToken()
  const { workspace } = useApp.getState()
  return {
    ...(token && { Authorization: `Bearer ${token}` }),
    ...(workspace && { 'LIGHTRAG-WORKSPACE': workspace })
  }
}

http.interceptors.request.use((config) => {
  const { Authorization, ...workspace } = sessionHeaders()
  if (Authorization && !config.anonymous) config.headers.set('Authorization', Authorization)
  // El último argumento respeta la cabecera de una petición a otro workspace.
  config.headers.set(workspace, false)
  return config
})

http.interceptors.response.use(
  (response) => {
    const renewed = response.headers['x-new-token']
    if (renewed) renewToken(renewed)
    return response
  },
  async (error: AxiosError) => {
    const { response, config } = error
    if (!response) throw error // no hay red, tarda demasiado o se ha cancelado
    const failure = new HttpError(response.status, response.data)
    if (!config || config.anonymous) throw failure
    if (response.status === 401) {
      const { guest } = useAuth.getState()
      if (guest && !config.retried && (await renewGuest()))
        return http({ ...config, retried: true })
      signOut({ expired: !guest })
    }
    // Pide una clave de API: puede que el servicio haya cambiado la forma de entrar.
    if (response.status === 403 && /api key/i.test(detailOf(response.data))) await checkAccess()
    throw failure
  }
)

const detailOf = (data: unknown) => String((data as { detail?: unknown } | null)?.detail ?? '')

/** Averigua cómo se entra en este servicio y ajusta la sesión: si está abierto, se entra como invitado. */
export async function checkAccess(): Promise<AccessMode> {
  let mode: AccessMode = 'unknown'
  try {
    const { data } = await http.get<AuthStatus>('/auth-status', { anonymous: true, timeout: 5000 })
    mode = accessMode(data)
    if (mode === 'guest') startSession(data.access_token!)
    // Se han creado cuentas: un invitado no se convierte en usuario.
    if (mode === 'account' && useAuth.getState().guest) endSession()
    document.title = data.webui_title?.trim() || 'GraphRAG'
  } catch {
    /* el servidor no responde: no se sabe */
  }
  useAuth.setState({ mode })
  return mode
}

let renewing: Promise<boolean> | null = null

/** Un invitado no tiene contraseña que volver a escribir: se pide otro token, uno para todas las peticiones. */
function renewGuest() {
  renewing ??= checkAccess()
    .then((mode) => mode === 'guest')
    .finally(() => {
      renewing = null
    })
  return renewing
}

/** Comprueba el usuario y la contraseña y devuelve la respuesta de POST /login. */
export async function login(username: string, password: string) {
  const form = new URLSearchParams({ grant_type: 'password', username, password })
  const { data } = await http.post<{ access_token: string; auth_mode?: string }>('/login', form, {
    anonymous: true
  })
  return data
}
