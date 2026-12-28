import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { HashRouter, Route, Routes } from 'react-router-dom'
import { endSession, startSession, useAuth } from '@/lib/auth'
import { returnTo } from '@/lib/returnRoute'
import { serve } from '@/test/server'
import { tokenFor } from '@/test/session'
import { AuthGate } from './AuthGate'

const guest = {
  data: {
    auth_configured: false,
    api_key_configured: false,
    access_token: tokenFor({ sub: 'guest', role: 'guest' })
  }
}
const accounts = { data: { auth_configured: true } }

const open = (route: string) => {
  window.location.hash = route
  render(
    <HashRouter>
      <AuthGate>
        <Routes>
          <Route path="/login" element="Pantalla de acceso" />
          <Route path="*" element="Dentro" />
        </Routes>
      </AuthGate>
    </HashRouter>
  )
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  endSession()
  useAuth.setState({ mode: 'checking' })
})
afterEach(cleanup)

describe('entrada a la interfaz', () => {
  test('no se enseña nada de dentro hasta saber cómo se entra', async () => {
    serve({ '/auth-status': guest })
    open('/documentos')
    expect(screen.queryByText('Dentro')).toBeNull()
    expect(screen.getByRole('status').textContent).toContain('Comprobando el acceso')
    await screen.findByText('Dentro')
  })

  test('un enlace directo pide entrar primero y se recuerda para volver', async () => {
    serve({ '/auth-status': accounts })
    open('/documentos?page=2')
    await screen.findByText('Pantalla de acceso')
    expect(returnTo()).toBe('/documentos?page=2')
  })

  test('quien ya ha entrado va directo a la página', async () => {
    startSession(tokenFor({ sub: 'ana', role: 'user' }))
    serve({ '/auth-status': accounts })
    open('/documentos')
    await screen.findByText('Dentro')
    expect(window.location.hash).toBe('#/documentos')
  })

  test('solo con la clave maestra explica qué falta', async () => {
    serve({ '/auth-status': { data: { auth_configured: false, api_key_configured: true } } })
    open('/')
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Faltan las cuentas de acceso')
    expect(alert.textContent).toContain('AUTH_ACCOUNTS')
  })

  test('si el servidor no responde se puede volver a comprobar', async () => {
    serve({})
    open('/')
    const retry = await screen.findByRole('button', { name: 'Volver a comprobar' })
    serve({ '/auth-status': guest })
    fireEvent.click(retry)
    await screen.findByText('Dentro')
  })
})
