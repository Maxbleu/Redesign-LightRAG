import { Eye, RotateCw, Trash2, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Button, Callout, CopyId, KeyValues, Loading } from '@/components/ui'
import { formatDate } from '@/lib/format'
import type { Doc } from '@/lib/types'
import { chunkingOf, groupOf } from './describe'
import { DocStatus } from './DocStatus'

const count = (n?: number) => (n === undefined || n === null ? '—' : n.toLocaleString('es-ES'))

export function DocAside({
  doc,
  state,
  pct,
  onClose,
  onText,
  onReprocess,
  onDelete
}: {
  doc: Doc | null
  state: 'none' | 'loading' | 'missing' | 'ok'
  pct?: number
  onClose: () => void
  onText: () => void
  onReprocess: () => void
  onDelete: () => void
}) {
  const ref = useRef<HTMLElement>(null)
  // en pantallas estrechas el panel queda debajo de la lista: se baja hasta él
  useEffect(() => {
    if (doc?.id && window.innerWidth < 1000)
      ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [doc?.id])
  const close = (
    <Button
      kind="ghost"
      size="sm"
      aria-label="Cerrar panel"
      icon={<X size={18} />}
      onClick={onClose}
    />
  )
  if (!doc)
    return (
      <aside ref={ref} className="gr-aside" aria-label="Detalle del documento">
        <div className="inline between">
          <p className="cap">Documento</p>
          {state === 'missing' && close}
        </div>
        {state === 'loading' ? (
          <Loading />
        ) : (
          <p className="small muted" style={{ margin: 0 }}>
            {state === 'missing'
              ? 'Ese documento ya no está en este workspace.'
              : 'Pulsa un documento de la lista para ver su estado, sus fragmentos y su texto.'}
          </p>
        )}
        <Callout title="Borrar un documento">
          Borra también las entidades y relaciones que solo existían por él. Las que comparte con
          otros documentos se conservan.
        </Callout>
      </aside>
    )
  const group = groupOf(doc.status)
  const how = chunkingOf(doc)
  return (
    <aside ref={ref} className="gr-aside" aria-label="Detalle del documento">
      <div className="inline between" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
        <div className="grow">
          <p className="cap">Documento seleccionado</p>
          <h2 className="aside-title" style={{ fontSize: 19, marginBottom: 8 }}>
            {doc.file_path || 'Texto insertado'}
          </h2>
          <DocStatus doc={doc} pct={pct} />
        </div>
        {close}
      </div>
      {group === 'failed' && (
        <Callout kind="err" title="La ingesta falló">
          {doc.error_msg || 'El servicio no guardó el motivo. Mira el registro del pipeline.'}
        </Callout>
      )}
      <KeyValues
        rows={[
          ['ID', <CopyId key="i" value={doc.id} />],
          ['Track ID', <CopyId key="t" value={doc.track_id} />],
          ['Texto', doc.content_length ? `${count(doc.content_length)} caracteres` : '—'],
          ['Fragmentos', count(doc.chunks_count)],
          ...(how ? [['Fragmentación', how] as [string, string]] : []),
          ['Creado', formatDate(doc.created_at)],
          ['Actualizado', formatDate(doc.updated_at)]
        ]}
      />
      {doc.content_summary && (
        <div className="stack g8">
          <span className="small muted">Principio del texto</span>
          <p className="excerpt">{doc.content_summary}</p>
        </div>
      )}
      <div className="pair">
        {group === 'failed' && (
          <Button kind="pri" className="wide" icon={<RotateCw size={16} />} onClick={onReprocess}>
            Reprocesar fallidos
          </Button>
        )}
        <Button kind="out" icon={<Eye size={16} />} disabled={!doc.content_length} onClick={onText}>
          Ver texto
        </Button>
        <Button
          kind="dng"
          icon={<Trash2 size={16} />}
          disabled={group === 'processing' || group === 'deleting'}
          onClick={onDelete}
        >
          Eliminar
        </Button>
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        Eliminar un documento borra también las entidades y relaciones que solo existían por él.
        {group === 'failed' &&
          ' «Reprocesar fallidos» repite todos los documentos fallidos a la vez.'}
      </p>
    </aside>
  )
}
