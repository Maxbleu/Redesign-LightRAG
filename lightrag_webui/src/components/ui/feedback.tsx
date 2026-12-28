import type { ReactNode } from 'react'
import { AlertTriangle, ArrowRight, Check, CircleDashed, Info, Loader2 } from 'lucide-react'

export type ChipKind = 'ok' | 'err' | 'run' | 'none' | 'inh'

export function StatusChip({ kind, children }: { kind: ChipKind; children?: ReactNode }) {
  const map: Record<ChipKind, [ReactNode, string, string]> = {
    ok: [<Check size={14} key="i" />, 'ok', 'Conectado'],
    err: [<AlertTriangle size={14} key="i" />, 'err', 'Error'],
    run: [<Loader2 size={14} className="spin" key="i" />, 'run', 'Probando…'],
    none: [<CircleDashed size={14} key="i" />, 'none', 'Sin configurar'],
    inh: [<ArrowRight size={14} key="i" />, 'none', 'Hereda']
  }
  const [ic, cls, txt] = map[kind]
  return (
    <span className={`chip ${cls}`}>
      {ic}
      {children ?? txt}
    </span>
  )
}

export function Callout({
  kind = 'info',
  title,
  children
}: {
  kind?: 'err' | 'info' | 'ok'
  title: ReactNode
  children?: ReactNode
}) {
  const ic =
    kind === 'err' ? (
      <AlertTriangle size={17} />
    ) : kind === 'ok' ? (
      <Check size={17} />
    ) : (
      <Info size={17} />
    )
  return (
    <div className={`callout ${kind}`} role={kind === 'err' ? 'alert' : 'status'}>
      <span className="ic" style={{ display: 'flex', marginTop: 1 }}>
        {ic}
      </span>
      <div style={{ minWidth: 0 }}>
        <div className="t">{title}</div>
        {children && <div className="d">{children}</div>}
      </div>
    </div>
  )
}

export function Progress({
  label,
  value,
  detail,
  sub
}: {
  label: ReactNode
  value: number
  detail?: ReactNode
  sub?: ReactNode
}) {
  const v = Math.max(0, Math.min(100, Math.round(value)))
  return (
    <div className="stack g8">
      <div className="inline between base" style={{ fontWeight: 500, fontSize: 13.5 }}>
        <span>{label}</span>
        <span className="mono">{v} %</span>
      </div>
      <div
        className="progress"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={v}
        aria-label={typeof label === 'string' ? label : 'Progreso'}
      >
        <div style={{ width: `${v}%` }} />
      </div>
      {detail && (
        <div className="inline between base small muted">
          <span>{detail}</span>
          {sub && <span style={{ whiteSpace: 'nowrap' }}>{sub}</span>}
        </div>
      )}
    </div>
  )
}

export function Loading({ children = 'Cargando…' }: { children?: ReactNode }) {
  return (
    <span className="inline small muted" role="status">
      <Loader2 size={15} className="spin" />
      {children}
    </span>
  )
}

export function Empty({
  icon,
  title,
  desc,
  action
}: {
  icon?: ReactNode
  title: ReactNode
  desc?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="empty">
      {icon && <span className="muted">{icon}</span>}
      <div style={{ fontWeight: 600 }}>{title}</div>
      {desc && (
        <div className="small muted" style={{ maxWidth: '48ch' }}>
          {desc}
        </div>
      )}
      {action}
    </div>
  )
}
