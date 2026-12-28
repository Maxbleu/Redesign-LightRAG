/** Lectura del token de sesión (JWT). La firma solo la puede comprobar el servidor. */

export type Claims = { sub?: string; role?: string; exp?: number }

/** Lo que dice el token, o null si está roto. */
export function readClaims(token: string): Claims | null {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  try {
    // base64url: con - y _ en lugar de + y /, y el texto en UTF-8
    const binary = atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
    const claims = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    return claims && typeof claims === 'object' ? claims : null
  } catch {
    return null
  }
}

export const isExpired = ({ exp }: Claims) => typeof exp !== 'number' || exp * 1000 <= Date.now()
