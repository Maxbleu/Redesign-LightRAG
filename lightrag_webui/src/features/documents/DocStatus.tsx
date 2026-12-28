import { AlertTriangle, Check, Clock, Loader2 } from 'lucide-react'
import type { Doc } from '@/lib/types'
import { groupOf } from './describe'

const LOOK = {
  processed: { text: 'Procesado', cls: '', Icon: Check },
  failed: { text: 'Fallido', cls: 'danger', Icon: AlertTriangle },
  pending: { text: 'Pendiente', cls: 'muted', Icon: Clock },
  processing: { text: 'Procesando', cls: 'hl', Icon: Loader2 },
  deleting: { text: 'Borrando', cls: 'muted', Icon: Loader2 }
}

/** `pct` es lo que lleva leído ese documento, no la ingesta entera. */
export function DocStatus({ doc, pct }: { doc: Doc; pct?: number }) {
  const group = groupOf(doc.status)
  const { text, cls, Icon } = LOOK[group]
  return (
    <span className={`doc-status ${cls}`}>
      <Icon size={14} className={Icon === Loader2 ? 'spin' : undefined} />
      {text}
      {group === 'processing' && pct !== undefined ? ` ${pct} %` : ''}
    </span>
  )
}
