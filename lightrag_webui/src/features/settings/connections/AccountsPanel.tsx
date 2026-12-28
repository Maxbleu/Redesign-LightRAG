import { KeyRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Card, KeyValues } from '@/components/ui'
import type { SetupStatus } from '@/lib/types'
import { PanelHead } from './Panel'

export function AccountsPanel({
  setup,
  onClose
}: {
  setup: SetupStatus | null
  onClose: () => void
}) {
  return (
    <>
      <PanelHead
        title="Cuentas de la interfaz"
        kind={setup?.auth.accounts ? 'ok' : 'none'}
        onClose={onClose}
      />
      <p className="small" style={{ margin: 0, lineHeight: 1.55 }}>
        {setup?.auth.accounts
          ? 'La interfaz pide usuario y contraseña.'
          : 'No hay cuentas: cualquiera con la URL entra como invitado.'}
      </p>
      <Card title="Cómo se configuran" p16>
        <ol
          className="num"
          style={{
            margin: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            fontSize: 13.5,
            lineHeight: 1.5
          }}
        >
          <li>En Railway, abre las variables del servicio.</li>
          <li>
            Añade <span className="mono">AUTH_ACCOUNTS</span> con{' '}
            <span className="mono">usuario:contraseña</span> (varias, separadas por comas).
          </li>
          <li>
            Añade <span className="mono">TOKEN_SECRET</span> con un texto largo y aleatorio.
          </li>
          <li>Railway reinicia el servicio y la interfaz pide entrar.</li>
        </ol>
      </Card>
      <KeyValues
        rows={[
          [
            'Clave maestra (LIGHTRAG_API_KEY)',
            setup?.auth.api_key ? 'Configurada' : 'Sin configurar'
          ]
        ]}
      />
      <Link to="/api" className="btn out full">
        <KeyRound size={16} />
        Gestionar claves de API
      </Link>
    </>
  )
}
