import type { ReactNode } from 'react'
import { AlertTriangle, Eye, Pencil, Plus, RotateCw } from 'lucide-react'
import { Button, StatusChip } from '@/components/ui'
import type { Connection } from '@/lib/types'
import { chipOf } from './chip'

/** Se definen en las variables del servicio: aquí solo se ven. */
const READ_ONLY = ['accounts', 'postgres']
/** No son un servicio al que llamar. */
const NOT_TESTABLE = ['accounts', 'apikeys']

type Props = {
  conn: Connection
  icon: ReactNode
  selected: boolean
  testing: boolean
  onOpen: () => void
  onTest: () => void
  onStop: () => void
}

/** Una conexión: qué usa, si funciona y qué se puede hacer con ella. */
export function ConnectionRow({ conn, icon, selected, testing, onOpen, onTest, onStop }: Props) {
  const { id, title, state, summary } = conn
  const [kind, text] = testing ? (['run'] as const) : chipOf(state)
  const failure = state === 'error' && conn.last_test?.error
  const readOnly = READ_ONLY.includes(id)
  const verb = readOnly ? 'Ver' : 'Editar'
  return (
    <li>
      <div className={`conn-row ${selected ? 'sel-ring' : ''}`}>
        <span className="c-ic">{icon}</span>
        <div className="c-txt">
          <div style={{ fontWeight: 600 }}>{title}</div>
          <div className="small muted" style={{ marginTop: 2 }}>
            {summary || '—'}
            {testing && ' · en prueba'}
          </div>
          {failure && (
            <div
              className="small danger inline"
              style={{ marginTop: 6, flexWrap: 'nowrap', alignItems: 'flex-start' }}
            >
              <span style={{ display: 'flex', marginTop: 1 }}>
                <AlertTriangle size={14} />
              </span>
              <span>{failure}</span>
            </div>
          )}
        </div>
        <div className="c-chip">
          <StatusChip kind={kind}>{text}</StatusChip>
        </div>
        <div className="c-act">
          {testing ? (
            <Button
              kind="ghost"
              size="sm"
              aria-label={`Cancelar la prueba de ${title}`}
              onClick={onStop}
            >
              Cancelar prueba
            </Button>
          ) : state === 'none' && id !== 'accounts' ? (
            <Button
              kind="pri"
              size="sm"
              icon={<Plus size={15} />}
              aria-label={`Configurar ${title}`}
              onClick={onOpen}
            >
              Configurar
            </Button>
          ) : (
            <>
              {!NOT_TESTABLE.includes(id) && state !== 'inherit' && (
                <Button
                  kind="ghost"
                  size="sm"
                  icon={<RotateCw size={15} />}
                  aria-label={`Probar ${title}`}
                  onClick={onTest}
                >
                  Probar
                </Button>
              )}
              <Button
                kind="out"
                size="sm"
                icon={readOnly ? <Eye size={15} /> : <Pencil size={15} />}
                aria-label={`${verb} ${title}`}
                onClick={onOpen}
              >
                {verb}
              </Button>
            </>
          )}
        </div>
      </div>
    </li>
  )
}
