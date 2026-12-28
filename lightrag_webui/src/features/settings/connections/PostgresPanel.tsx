import { RotateCw } from 'lucide-react'
import { Button, Callout, KeyValues } from '@/components/ui'
import type { Connection, SetupStatus } from '@/lib/types'
import { TestView } from '../form'
import { PanelHead } from './Panel'

/** La base de datos solo se enseña y se prueba: se define en las variables del servicio. */
export function PostgresPanel({
  setup,
  conn,
  onClose,
  onTest,
  testing
}: {
  setup: SetupStatus | null
  conn: Connection
  onClose: () => void
  onTest: () => void
  testing: boolean
}) {
  const db = setup?.database
  return (
    <>
      <PanelHead title="PostgreSQL" conn={conn} onClose={onClose} />
      <KeyValues
        rows={[
          [
            'Servidor',
            <span className="mono small" key="h">
              {db?.host || '—'}
            </span>
          ],
          ['Versión', db?.server_version || '—'],
          ['Extensión vector', db?.pgvector_version || 'No instalada'],
          ['Latencia', db?.latency_ms !== undefined ? `${db.latency_ms} ms` : '—']
        ]}
      />
      <TestView r={conn.last_test} />
      <Button
        kind="out"
        icon={<RotateCw size={16} />}
        className="full"
        busy={testing}
        onClick={onTest}
      >
        Probar conexión
      </Button>
      <Callout title="Se define en Railway">
        La conexión sale de DATABASE_URL (o de POSTGRES_HOST, POSTGRES_USER…) en las variables del
        servicio, porque el servicio la necesita para arrancar.
      </Callout>
    </>
  )
}
