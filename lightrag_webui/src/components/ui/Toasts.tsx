import { AlertTriangle, Check, Info, RotateCw, X } from 'lucide-react'
import { useApp } from '@/lib/store'
import { Button } from './Button'

export function Toasts() {
  const { toasts, dismiss } = useApp()
  return (
    <div aria-live="polite" className="toasts">
      {toasts.map((t) => (
        <div
          key={t.id}
          role={t.kind === 'err' ? 'alert' : 'status'}
          className="card p16"
          style={{
            flexDirection: 'row',
            gap: 10,
            alignItems: 'flex-start',
            borderColor: t.kind === 'err' ? 'var(--dng)' : 'var(--bd)',
            boxShadow: 'var(--shd)',
            padding: 14
          }}
        >
          <span
            style={{
              display: 'flex',
              marginTop: 1,
              color: t.kind === 'err' ? 'var(--dng)' : 'var(--fg)'
            }}
          >
            {t.kind === 'err' ? (
              <AlertTriangle size={18} />
            ) : t.kind === 'ok' ? (
              <Check size={18} />
            ) : (
              <Info size={18} />
            )}
          </span>
          <div className="grow">
            <div style={{ fontWeight: 600, fontSize: 13.5 }}>{t.title}</div>
            {t.text && (
              <div className="small muted" style={{ marginTop: 2 }}>
                {t.text}
              </div>
            )}
            {t.retry && (
              <Button
                kind="out"
                size="sm"
                icon={<RotateCw size={15} />}
                style={{ marginTop: 8 }}
                onClick={() => {
                  dismiss(t.id)
                  t.retry!()
                }}
              >
                Reintentar
              </Button>
            )}
          </div>
          <button
            type="button"
            className="btn ghost icon xs"
            aria-label="Cerrar aviso"
            onClick={() => dismiss(t.id)}
          >
            <X size={16} />
          </button>
        </div>
      ))}
    </div>
  )
}
