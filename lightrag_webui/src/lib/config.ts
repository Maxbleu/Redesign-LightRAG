/** Configuración que el servidor escribe en la página al servirla (`_inject_runtime_config`, en lightrag_server.py). */
declare global {
  interface Window {
    __LIGHTRAG_CONFIG__?: { apiPrefix?: string; webuiPrefix?: string; webuiTitle?: string | null }
  }
}

/** Deja un prefijo como `/sitio`: con barra delante y sin ella detrás. Vacío si no hay ninguno. */
export function normalizePrefix(value?: string | null): string {
  const path = (value ?? '').trim().replace(/^\/+|\/+$/g, '')
  return path ? `/${path}` : ''
}

/** Prefijo de la API cuando la aplicación cuelga de una carpeta del dominio (`LIGHTRAG_API_PREFIX`). */
export const apiPrefix = normalizePrefix(
  typeof window === 'undefined' ? '' : window.__LIGHTRAG_CONFIG__?.apiPrefix
)

/** Dirección completa de la API, para enseñarla y para copiar los ejemplos. */
export const apiUrl = () => `${window.location.origin}${apiPrefix}`
