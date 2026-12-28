/** Lo que la pantalla de acceso necesita saber de la visita anterior. Dura lo que la pestaña. */
import { tab } from './storage'

const RETURN_TO = 'GR-RETURN-TO'
const EXPIRED = 'GR-SESSION-EXPIRED'

/** Página pedida antes de tener que entrar: se vuelve a ella después. */
export function rememberRoute(route: string) {
  if (route.length > 1 && route.startsWith('/') && !route.startsWith('/login'))
    tab.set(RETURN_TO, route)
}

/** La sesión terminó sola: se avisa en la pantalla de acceso y se vuelve a la misma página. */
export function rememberExpiredSession(route: string) {
  rememberRoute(route)
  tab.set(EXPIRED, '1')
}

export const sessionExpired = () => tab.get(EXPIRED) === '1'

export const forgetExpiredSession = () => tab.remove(EXPIRED)

/** A dónde ir después de entrar. Solo vale una vez. */
export function returnTo() {
  const route = tab.get(RETURN_TO)
  tab.remove(RETURN_TO)
  return route ?? '/'
}
