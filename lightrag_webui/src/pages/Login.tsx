import { type FormEvent, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, Eye, EyeOff, LogIn } from 'lucide-react'
import { GraphIcon } from '@/components/GraphIcon'
import { ThemeButton } from '@/components/ThemeButton'
import { NetworkArt } from '@/features/auth/NetworkArt'
import { startSession, useAuth } from '@/lib/auth'
import { failedWith } from '@/lib/errors'
import { checkAccess, login } from '@/lib/http'
import { forgetExpiredSession, returnTo, sessionExpired } from '@/lib/returnRoute'

type Failure = { title: string; text?: string }
const EMPTY: Failure = { title: 'Escribe el usuario y la contraseña.' }
const WRONG: Failure = { title: 'Usuario o contraseña incorrectos.' }
const TOO_MANY: Failure = {
  title: 'Demasiados intentos.',
  text: 'Espera 60 s antes de volver a probar.'
}
const NO_ANSWER: Failure = {
  title: 'No se pudo entrar.',
  text: 'El servidor no responde. Vuelve a probar en un momento.'
}
const EXPIRED: Failure = {
  title: 'La sesión ha caducado.',
  text: 'Vuelve a entrar para continuar.'
}

export default function LoginPage() {
  const navigate = useNavigate()
  const signedIn = useAuth((s) => s.signedIn)
  const [user, setUser] = useState('')
  const [pass, setPass] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Failure | null>(() => (sessionExpired() ? EXPIRED : null))
  const leaving = useRef(false)

  useEffect(forgetExpiredSession, [])
  useEffect(() => {
    if (!signedIn || leaving.current) return
    leaving.current = true
    navigate(returnTo(), { replace: true })
  }, [signedIn, navigate])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!user || !pass) {
      setError(EMPTY)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const { access_token, auth_mode } = await login(user, pass)
      // Mientras tanto se han quitado las cuentas: se vuelve a mirar cómo se entra ahora.
      if (auth_mode === 'disabled') await checkAccess()
      else startSession(access_token)
    } catch (e) {
      setError(failedWith(e, 429) ? TOO_MANY : failedWith(e, 401) ? WRONG : NO_ANSWER)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="gr" style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
      <div
        style={{
          position: 'relative',
          flex: '1 1 560px',
          minWidth: 0,
          minHeight: '100vh',
          background: 'var(--fg)',
          color: 'var(--bg)',
          overflow: 'hidden'
        }}
      >
        <NetworkArt />
        <div
          style={{
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            minHeight: '100vh',
            padding: '28px 36px',
            pointerEvents: 'none'
          }}
        >
          <div className="inline" style={{ gap: 10, fontWeight: 700, fontSize: 16 }}>
            <span
              style={{
                width: 28,
                height: 28,
                borderRadius: 8,
                background: 'var(--bg)',
                color: 'var(--fg)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <GraphIcon size={18} strokeWidth={2} />
            </span>
            GraphRAG
          </div>
          <p
            style={{
              margin: 0,
              maxWidth: '30ch',
              font: '600 28px/1.25 var(--font)',
              letterSpacing: '-0.01em'
            }}
          >
            Cada documento, conectado con los demás.
          </p>
        </div>
      </div>
      <main
        style={{
          flex: '1 1 480px',
          minWidth: 0,
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          padding: '20px 24px 28px',
          background: 'var(--bg)'
        }}
      >
        <div className="inline end">
          <ThemeButton />
        </div>
        <div
          style={{
            flex: '1 1 auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px 0'
          }}
        >
          <form
            onSubmit={submit}
            style={{
              width: '100%',
              maxWidth: 360,
              display: 'flex',
              flexDirection: 'column',
              gap: 20
            }}
          >
            <div>
              <h1 className="h1" style={{ fontSize: 28 }}>
                Iniciar sesión
              </h1>
              <p className="sub" style={{ marginTop: 8 }}>
                Gestor de conocimiento sobre PostgreSQL.
              </p>
            </div>
            <div className="field">
              <label htmlFor="l-user">Usuario</label>
              <input
                id="l-user"
                name="username"
                className="input"
                style={{ height: 48 }}
                autoComplete="username"
                value={user}
                onChange={(e) => setUser(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="l-pass">Contraseña</label>
              <div style={{ position: 'relative' }}>
                <input
                  id="l-pass"
                  name="password"
                  className="input"
                  style={{ height: 48, paddingRight: 52 }}
                  type={show ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={pass}
                  onChange={(e) => setPass(e.target.value)}
                />
                <button
                  type="button"
                  className="btn ghost icon"
                  aria-label={show ? 'Ocultar la contraseña' : 'Mostrar la contraseña'}
                  aria-pressed={show}
                  style={{ position: 'absolute', right: 4, top: 4 }}
                  onClick={() => setShow(!show)}
                >
                  {show ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>
            {error && (
              <div role="alert" className="login-error">
                <AlertTriangle size={16} />
                <span>
                  <b>{error.title}</b>
                  {error.text && <span>{error.text}</span>}
                </span>
              </div>
            )}
            <button
              type="submit"
              className="btn pri full"
              style={{ height: 48, fontSize: 15 }}
              disabled={busy}
            >
              <LogIn size={16} />
              Entrar
            </button>
          </form>
        </div>
        <p className="small muted" style={{ margin: 0, textAlign: 'center' }}>
          ¿Sin cuenta? Pide acceso a quien administra el servicio.
        </p>
      </main>
    </div>
  )
}
