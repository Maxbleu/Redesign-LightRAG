import { beforeEach, describe, expect, test } from 'bun:test'
import {
  forgetExpiredSession,
  rememberExpiredSession,
  rememberRoute,
  returnTo,
  sessionExpired
} from './returnRoute'

beforeEach(() => sessionStorage.clear())

describe('volver después de entrar', () => {
  test('se vuelve a la página pedida, una sola vez', () => {
    rememberRoute('/documentos?page=2')
    expect(returnTo()).toBe('/documentos?page=2')
    expect(returnTo()).toBe('/')
  })

  test('la portada, la propia pantalla de acceso y lo que no es una ruta no cuentan', () => {
    for (const route of ['', '/', '/login', 'https://example.com']) {
      rememberRoute(route)
      expect(returnTo()).toBe('/')
    }
  })

  test('una sesión caducada se avisa hasta que se ha visto, y conserva la página', () => {
    expect(sessionExpired()).toBe(false)
    rememberExpiredSession('/consulta')
    expect(sessionExpired()).toBe(true)
    forgetExpiredSession()
    expect(sessionExpired()).toBe(false)
    expect(returnTo()).toBe('/consulta')
  })

  test('sin almacenamiento de sesión se entra igual', () => {
    const storage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')!
    Object.defineProperty(globalThis, 'sessionStorage', {
      get: () => {
        throw new Error('bloqueado')
      },
      configurable: true
    })
    rememberExpiredSession('/consulta')
    expect(sessionExpired()).toBe(false)
    expect(returnTo()).toBe('/')
    Object.defineProperty(globalThis, 'sessionStorage', storage)
  })
})
