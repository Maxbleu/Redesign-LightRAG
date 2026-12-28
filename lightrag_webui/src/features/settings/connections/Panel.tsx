/** Lo común de los paneles que editan una conexión. */
import type { ReactNode } from 'react'
import { Check, RotateCw, X } from 'lucide-react'
import { Button, type ChipKind, StatusChip, useFixedBar } from '@/components/ui'
import type { Connection } from '@/lib/types'
import type { Form } from '../useSettingsForm'
import { chipOf } from './chip'

/** Lo que recibe el panel de cualquier conexión. `onChange`: se ha probado o guardado. */
export type PanelProps = {
  scopeKey: string
  scope: ReactNode
  ws: string
  conn: Connection
  onClose: () => void
  onChange: () => void
}

export function PanelHead({
  title,
  conn,
  onClose,
  kind
}: {
  title: string
  conn?: Connection
  onClose: () => void
  kind?: ChipKind
}) {
  const [chip, text] = kind ? [kind] : chipOf(conn?.state || 'none')
  return (
    <div className="inline between" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
      <div>
        <p className="cap">Editar conexión</p>
        <h2 style={{ margin: '8px 0', font: '700 20px/1.2 var(--font)' }}>{title}</h2>
        <StatusChip kind={chip}>{text}</StatusChip>
      </div>
      <Button
        kind="ghost"
        size="sm"
        aria-label="Cerrar panel"
        icon={<X size={18} />}
        onClick={onClose}
      />
    </div>
  )
}

export function ScopeNote({ scope }: { scope: ReactNode }) {
  return (
    <div className="stack g8">
      <span className="lbl">Dónde se guardan los cambios</span>
      <div>{scope}</div>
    </div>
  )
}

/** Con cambios sin guardar, los botones del panel se quedan a la vista, como la barra de guardar de las páginas. */
export function PanelButtons({
  form,
  testing,
  onTest,
  canSave,
  onSave
}: {
  form: Form
  testing: boolean
  onTest?: () => void
  canSave: boolean
  onSave: () => void
}) {
  const pending = form.changed.length > 0
  const bar = useFixedBar(pending)
  return (
    <>
      <div ref={bar} className={`pair ${pending ? 'pending' : ''}`}>
        <Button
          kind="out"
          icon={<RotateCw size={16} />}
          className="full"
          busy={testing}
          disabled={!onTest}
          onClick={onTest}
        >
          Probar conexión
        </Button>
        <Button
          kind="pri"
          icon={<Check size={16} />}
          className="full"
          busy={form.saving}
          disabled={!canSave}
          onClick={onSave}
        >
          Guardar
        </Button>
        {pending && (
          <Button kind="ghost" size="xs" className="wide" onClick={form.discard}>
            Descartar cambios
          </Button>
        )}
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        Se puede guardar aunque la prueba falle: la conexión queda marcada con error.
      </p>
    </>
  )
}
