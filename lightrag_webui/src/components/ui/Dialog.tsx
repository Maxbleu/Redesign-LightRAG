import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { AlertTriangle, X } from 'lucide-react'
import { Button } from './Button'
import { TextInput } from './fields'
import { whileOpen } from './whileOpen'

/** Con `locked` solo se cierra desde su propio botón: lo que enseña no se puede volver a ver. */
export function Dialog({
  open,
  onClose,
  title,
  children,
  wide,
  labelledBy,
  locked
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  wide?: boolean
  labelledBy?: string
  locked?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const id = useId()
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    const first = ref.current?.querySelector<HTMLElement>(
      'input, select, textarea, button:not([data-close])'
    )
    first?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !locked) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      prev?.focus?.()
    }
  }, [open, onClose, locked])
  if (!open) return null
  return (
    <div
      className="gr-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !locked) onClose()
      }}
    >
      <div
        ref={ref}
        className={`gr-dialog ${wide ? 'wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy || id}
      >
        <div className="inline between" style={{ alignItems: 'flex-start' }}>
          <h2 id={id} className="h2" style={{ fontSize: 17 }}>
            {title}
          </h2>
          {!locked && (
            <button
              type="button"
              data-close
              className="btn ghost icon sm"
              aria-label="Cerrar"
              onClick={onClose}
            >
              <X size={18} />
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  )
}

/** Confirmación escribiendo un nombre (acciones que borran datos). */
export const ConfirmDialog = whileOpen(function ConfirmDialog({
  open,
  onClose,
  title,
  text,
  word,
  action,
  onConfirm
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  text: ReactNode
  word: string
  action: string
  onConfirm: () => Promise<void> | void
}) {
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={
        <span className="inline">
          <AlertTriangle size={18} className="danger" />
          {title}
        </span>
      }
    >
      <div className="small" style={{ lineHeight: 1.55 }}>
        {text}
      </div>
      <TextInput
        label={
          <>
            Escribe <b>{word}</b> para confirmar
          </>
        }
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        mono
        autoComplete="off"
      />
      <div className="inline end">
        <Button kind="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button
          kind="dng"
          busy={busy}
          disabled={typed !== word}
          onClick={async () => {
            setBusy(true)
            try {
              await onConfirm()
              onClose()
            } finally {
              setBusy(false)
            }
          }}
        >
          {action}
        </Button>
      </div>
    </Dialog>
  )
})
