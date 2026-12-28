import { Fragment, type ReactNode } from 'react'
import { Copy } from 'lucide-react'
import { copyText } from '@/lib/clipboard'

/** ID largo: se ven el principio y el final, y se copia entero al pulsarlo. */
export function CopyId({ value }: { value?: string | null }) {
  if (!value) return <>—</>
  return (
    <button
      type="button"
      className="copy-id mono"
      title={`${value} · pulsa para copiarlo`}
      aria-label={`Copiar ${value}`}
      onClick={() => copyText(value, 'ID copiado')}
    >
      {value.length > 26 ? `${value.slice(0, 14)}…${value.slice(-6)}` : value}
      <Copy size={13} />
    </button>
  )
}

export function KeyValues({ rows }: { rows: [ReactNode, ReactNode][] }) {
  return (
    <dl className="kv">
      {rows.map(([k, v], i) => (
        <div key={i}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Nombre de un campo o de una variable: si no cabe, solo se parte tras un guion bajo. */
export function FieldName({ children }: { children: string }) {
  return (
    <>
      {children.split('_').map((part, i) => (
        <Fragment key={i}>
          {i > 0 && (
            <>
              _<wbr />
            </>
          )}
          {part}
        </Fragment>
      ))}
    </>
  )
}
