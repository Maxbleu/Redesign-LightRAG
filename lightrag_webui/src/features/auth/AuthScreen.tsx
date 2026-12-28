import { AlertTriangle, Loader2, RotateCw } from 'lucide-react'
import { GraphIcon } from '@/components/GraphIcon'
import { Button } from '@/components/ui'

const TEXT = {
  'api-key-only': {
    title: 'Faltan las cuentas de acceso',
    text: 'El servicio tiene una clave de API maestra (LIGHTRAG_API_KEY) y ninguna cuenta. Para entrar en la interfaz, añade AUTH_ACCOUNTS y TOKEN_SECRET en Railway y vuelve a desplegar. La clave sigue sirviendo para la API.'
  },
  unknown: {
    title: 'No se puede comprobar el acceso',
    text: 'El servidor no responde, o su versión no es la de esta interfaz. Si acabas de desplegar, espera a que termine y vuelve a comprobar.'
  }
}

type Props = { state: 'checking'; retry?: never } | { state: keyof typeof TEXT; retry: () => void }

/** Antes de entrar: se está comprobando cómo se entra, o no se puede entrar todavía y se dice por qué. */
export function AuthScreen({ state, retry }: Props) {
  if (state === 'checking') {
    return (
      <main className="gr auth-screen">
        <p role="status" className="inline muted">
          <Loader2 size={18} className="spin" />
          Comprobando el acceso…
        </p>
      </main>
    )
  }
  const { title, text } = TEXT[state]
  return (
    <main className="gr auth-screen">
      <section role="alert" className="card">
        <span className="gr-logo">
          <span className="mark">
            <GraphIcon size={18} strokeWidth={2} />
          </span>
          GraphRAG
        </span>
        <h1 className="h2">
          <AlertTriangle size={18} className="danger" />
          {title}
        </h1>
        <p className="muted">{text}</p>
        <div>
          <Button kind="out" icon={<RotateCw size={16} />} onClick={retry}>
            Volver a comprobar
          </Button>
        </div>
      </section>
    </main>
  )
}
