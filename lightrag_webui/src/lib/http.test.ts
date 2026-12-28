import { beforeEach, describe, expect, test } from 'bun:test'
import { serve } from '@/test/server'
import { tokenFor } from '@/test/session'
import { endSession, readToken, startSession, useAuth } from './auth'
import { checkAccess, http, HttpError, login } from './http'
import { sessionExpired } from './returnRoute'
import { useApp } from './store'

const guestToken = (sub = 'guest') => tokenFor({ sub, role: 'guest' })
const OPEN = { auth_configured: false, api_key_configured: false }

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  endSession()
  useAuth.setState({ mode: 'checking' })
  useApp.setState({ workspace: 'F1DB' })
  window.location.hash = '/documentos'
})

describe('peticiones', () => {
  test('llevan el token y el workspace elegido', async () => {
    const token = tokenFor({ sub: 'ana' })
    startSession(token)
    const requests = serve({ '/documents': {} })
    await http.get('/documents')
    expect(requests).toEqual([{ url: '/documents', token, workspace: 'F1DB' }])
  })

  test('se puede preguntar por otro workspace sin cambiar el elegido', async () => {
    const requests = serve({ '/connections': {} })
    await http.get('/connections', { headers: { 'LIGHTRAG-WORKSPACE': 'otro' } })
    expect(requests[0].workspace).toBe('otro')
  })

  test('el servidor alarga la sesión con un token nuevo', async () => {
    startSession(tokenFor({ sub: 'ana' }))
    const longer = tokenFor({ sub: 'ana', role: 'user' })
    serve({ '/documents': { headers: { 'x-new-token': longer } } })
    await http.get('/documents')
    expect(readToken()).toBe(longer)
  })

  test('un rechazo trae el código y lo que ha dicho el servidor', async () => {
    serve({ '/documents': { status: 409, data: { detail: 'El pipeline está trabajando' } } })
    const failure = await http.get('/documents').catch((e) => e)
    expect(failure).toBeInstanceOf(HttpError)
    expect(failure).toMatchObject({ status: 409, data: { detail: 'El pipeline está trabajando' } })
  })
})

describe('sesión rechazada', () => {
  test('la de una cuenta se cierra y se pide entrar otra vez', async () => {
    startSession(tokenFor({ sub: 'ana', role: 'user' }))
    serve({ '/documents': { status: 401 } })
    await expect(http.get('/documents')).rejects.toBeInstanceOf(HttpError)
    expect(useAuth.getState().signedIn).toBe(false)
    expect(sessionExpired()).toBe(true)
    expect(window.location.hash).toBe('#/login')
  })

  test('la de un invitado se renueva sola, una vez para todas las peticiones', async () => {
    const old = guestToken('viejo')
    const fresh = guestToken('nuevo')
    startSession(old)
    const guarded = ({ token }: { token: string | null }) =>
      token === fresh ? { data: 'bien' } : { status: 401 }
    const requests = serve({
      '/documents': guarded,
      '/graph': guarded,
      '/auth-status': { data: { ...OPEN, access_token: fresh } }
    })
    const answers = await Promise.all([http.get('/documents'), http.get('/graph')])
    expect(answers.map((r) => r.data)).toEqual(['bien', 'bien'])
    expect(requests.filter((r) => r.url === '/auth-status')).toHaveLength(1)
  })

  test('si el token nuevo tampoco vale, no se insiste', async () => {
    startSession(guestToken())
    const requests = serve({
      '/documents': { status: 401 },
      '/auth-status': { data: { ...OPEN, access_token: guestToken() } }
    })
    await expect(http.get('/documents')).rejects.toBeInstanceOf(HttpError)
    expect(requests.map((r) => r.url)).toEqual(['/documents', '/auth-status', '/documents'])
    expect(useAuth.getState().signedIn).toBe(false)
  })
})

describe('comprobar el acceso', () => {
  test('en un servicio abierto se entra como invitado', async () => {
    serve({ '/auth-status': { data: { ...OPEN, access_token: guestToken() } } })
    expect(await checkAccess()).toBe('guest')
    expect(useAuth.getState()).toMatchObject({ mode: 'guest', signedIn: true, guest: true })
  })

  test('si se han creado cuentas, el invitado tiene que entrar con la suya', async () => {
    startSession(guestToken())
    serve({ '/auth-status': { data: { auth_configured: true } } })
    expect(await checkAccess()).toBe('account')
    expect(useAuth.getState().signedIn).toBe(false)
  })

  test('quien ya tenía su sesión la conserva', async () => {
    startSession(tokenFor({ sub: 'ana', role: 'user' }))
    serve({ '/auth-status': { data: { auth_configured: true } } })
    await checkAccess()
    expect(useAuth.getState()).toMatchObject({ mode: 'account', signedIn: true, user: 'ana' })
  })

  test('si el servidor no contesta no se sabe, y no se pierde la sesión', async () => {
    startSession(tokenFor({ sub: 'ana', role: 'user' }))
    serve({})
    expect(await checkAccess()).toBe('unknown')
    expect(useAuth.getState().signedIn).toBe(true)
  })

  test('si pide una clave de API se vuelve a mirar cómo se entra', async () => {
    startSession(guestToken())
    serve({
      '/documents': { status: 403, data: { detail: 'API Key required' } },
      '/auth-status': { data: { auth_configured: false, api_key_configured: true } }
    })
    await expect(http.get('/documents')).rejects.toMatchObject({ status: 403 })
    expect(useAuth.getState().mode).toBe('api-key-only')
  })
})

test('una contraseña equivocada no cierra ninguna sesión ni manda el token', async () => {
  startSession(tokenFor({ sub: 'ana', role: 'user' }))
  const requests = serve({ '/login': { status: 401 } })
  await expect(login('ana', 'mal')).rejects.toMatchObject({ status: 401 })
  expect(requests[0].token).toBeNull()
  expect(useAuth.getState().signedIn).toBe(true)
})
