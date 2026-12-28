import { beforeEach, describe, expect, test } from 'bun:test'
import { secondsFromNow, tokenFor } from '@/test/session'
import { accessMode, endSession, readToken, signOut, startSession, useAuth } from './auth'
import { addToHistory, readHistory } from './queryHistory'
import { returnTo, sessionExpired } from './returnRoute'

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  endSession()
  window.location.hash = ''
})

/** Entrar o salir en otra pestaña: el navegador avisa a las demás. */
const otherTab = (token: string | null) => {
  if (token) localStorage.setItem('LIGHTRAG-API-TOKEN', token)
  else localStorage.removeItem('LIGHTRAG-API-TOKEN')
  window.dispatchEvent(new StorageEvent('storage', { key: 'LIGHTRAG-API-TOKEN' }))
}

describe('cómo se entra en el servicio', () => {
  test('con cuentas se pide usuario, y sin nada se entra como invitado', () => {
    expect(accessMode({ auth_configured: true, api_key_configured: true })).toBe('account')
    expect(
      accessMode({ auth_configured: false, api_key_configured: false, access_token: 'x' })
    ).toBe('guest')
  })

  test('solo con clave maestra no se puede entrar en la interfaz', () => {
    expect(accessMode({ auth_configured: false, api_key_configured: true })).toBe('api-key-only')
  })

  test('si el servidor no lo dice, no se supone que esté abierto', () => {
    expect(accessMode({ auth_configured: false, access_token: 'x' })).toBe('unknown')
    expect(accessMode({ auth_configured: false, api_key_configured: false })).toBe('unknown')
  })
})

describe('sesión', () => {
  test('el token dice quién ha entrado y si es un invitado', () => {
    startSession(tokenFor({ sub: 'ana', role: 'user' }))
    expect(useAuth.getState()).toMatchObject({ signedIn: true, guest: false, user: 'ana' })
    startSession(tokenFor({ sub: 'guest', role: 'guest' }))
    expect(useAuth.getState()).toMatchObject({ signedIn: true, guest: true, user: 'guest' })
  })

  test('otra persona en el mismo navegador no ve lo que preguntó la anterior', () => {
    startSession(tokenFor({ sub: 'ana' }))
    addToHistory('F1DB', { q: 'Mónaco', mode: 'mix', at: 0 })
    startSession(tokenFor({ sub: 'ana' }))
    expect(readHistory('F1DB')).toHaveLength(1)
    startSession(tokenFor({ sub: 'luis' }))
    expect(readHistory('F1DB')).toEqual([])
  })

  test('entrar o salir en una pestaña vale para las demás', () => {
    otherTab(tokenFor({ sub: 'ana' }))
    expect(useAuth.getState()).toMatchObject({ signedIn: true, user: 'ana' })
    otherTab(null)
    expect(useAuth.getState().signedIn).toBe(false)
  })

  test('un token caducado o roto se borra y no cuenta como sesión', () => {
    for (const token of [tokenFor({ sub: 'ana', exp: secondsFromNow(-1) }), 'roto']) {
      otherTab(token)
      expect(useAuth.getState().signedIn).toBe(false)
      expect(readToken()).toBeNull()
    }
  })

  test('cerrar la sesión lleva al acceso sin avisos', () => {
    startSession(tokenFor({ sub: 'ana' }))
    window.location.hash = '/documentos'
    signOut()
    expect(window.location.hash).toBe('#/login')
    expect(sessionExpired()).toBe(false)
    expect(returnTo()).toBe('/')
  })

  test('si caduca se avisa una vez y se vuelve a la misma página', () => {
    startSession(tokenFor({ sub: 'ana' }))
    window.location.hash = '/documentos?page=2'
    signOut({ expired: true })
    signOut({ expired: true }) // el rechazo de otra petición de la misma página
    expect(window.location.hash).toBe('#/login')
    expect(sessionExpired()).toBe(true)
    expect(returnTo()).toBe('/documentos?page=2')
  })
})
