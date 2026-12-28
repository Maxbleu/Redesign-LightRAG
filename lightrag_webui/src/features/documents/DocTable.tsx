import { Eye, RotateCw, Trash2 } from 'lucide-react'
import { Loading } from '@/components/ui'
import { formatDate } from '@/lib/format'
import type { Doc } from '@/lib/types'
import { groupOf } from './describe'
import { DocStatus } from './DocStatus'

type TableProps = {
  /** null: aún se está cargando. */
  docs: Doc[] | null
  failed: boolean
  workspace: string
  openId: string
  selected: Map<string, Doc>
  /** Avance de los documentos que se están procesando, por id. */
  progress?: Record<string, number>
  onPick: (docs: Doc[], on: boolean) => void
  onOpen: (id: string) => void
  onRead: (doc: Doc) => void
  onReprocess: () => void
  onDelete: (doc: Doc) => void
}

export function DocTable({
  docs,
  failed,
  workspace,
  openId,
  selected,
  progress,
  onPick,
  onOpen,
  onRead,
  onReprocess,
  onDelete
}: TableProps) {
  const every = !!docs?.length && docs.every((d) => selected.has(d.id))
  return (
    <div className="tbl-wrap">
      <table className="tbl docs" aria-label={`Documentos del workspace ${workspace}`}>
        <thead>
          <tr>
            <th scope="col" className="check">
              <input
                type="checkbox"
                aria-label="Seleccionar todos los documentos de la página"
                checked={every}
                disabled={!docs?.length}
                onChange={() => onPick(docs || [], !every)}
              />
            </th>
            <th scope="col">Documento</th>
            <th scope="col" style={{ width: '18%' }}>
              Estado
            </th>
            <th scope="col" className="r hide-sm" style={{ width: '11%' }}>
              Fragmentos
            </th>
            <th scope="col" className="r hide-sm" style={{ width: '11%' }}>
              Caracteres
            </th>
            <th scope="col" className="hide-sm" style={{ width: '14%' }}>
              Actualizado
            </th>
            <th scope="col" className="r acts">
              <span className="sr">Acciones</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {!docs && !failed && (
            <tr>
              <td colSpan={7}>
                <Loading />
              </td>
            </tr>
          )}
          {docs?.map((d) => (
            <DocRow
              key={d.id}
              doc={d}
              current={d.id === openId}
              checked={selected.has(d.id)}
              pct={progress?.[d.id]}
              onPick={(on) => onPick([d], on)}
              onOpen={() => onOpen(d.id)}
              onRead={() => onRead(d)}
              onReprocess={onReprocess}
              onDelete={() => onDelete(d)}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}

type RowProps = {
  doc: Doc
  current: boolean
  checked: boolean
  pct?: number
  onPick: (on: boolean) => void
  onOpen: () => void
  onRead: () => void
  onReprocess: () => void
  onDelete: () => void
}

function DocRow({
  doc,
  current,
  checked,
  pct,
  onPick,
  onOpen,
  onRead,
  onReprocess,
  onDelete
}: RowProps) {
  const name = doc.file_path || 'Texto insertado'
  const group = groupOf(doc.status)
  return (
    <tr className={checked || current ? 'sel' : ''}>
      <td className="check">
        <input
          type="checkbox"
          aria-label={`Seleccionar ${name}`}
          checked={checked}
          onChange={(e) => onPick(e.target.checked)}
        />
      </td>
      <th scope="row">
        <button
          type="button"
          className="doc-name"
          aria-current={current ? 'true' : undefined}
          onClick={onOpen}
        >
          <span>{name}</span>
          <span className="mono small muted" title={doc.id}>
            {doc.id}
          </span>
        </button>
        <span className="below">
          <DocStatus doc={doc} pct={pct} />
        </span>
      </th>
      <td>
        <DocStatus doc={doc} pct={pct} />
      </td>
      <td className="r hide-sm">{doc.chunks_count?.toLocaleString('es-ES') ?? '—'}</td>
      <td className="r hide-sm">
        {doc.content_length ? doc.content_length.toLocaleString('es-ES') : '—'}
      </td>
      <td className="muted hide-sm">{formatDate(doc.updated_at)}</td>
      <td className="acts">
        <div>
          {group === 'failed' && (
            <button
              type="button"
              className="hbtn s redo"
              aria-label="Reprocesar todos los fallidos"
              title="Reprocesar todos los fallidos"
              onClick={onReprocess}
            >
              <RotateCw size={16} />
            </button>
          )}
          {doc.content_length ? (
            <button
              type="button"
              className="hbtn s see"
              aria-label={`Ver el texto de ${name}`}
              title="Ver texto"
              onClick={onRead}
            >
              <Eye size={16} />
            </button>
          ) : (
            <span className="slot see" />
          )}
          {group !== 'processing' && group !== 'deleting' ? (
            <button
              type="button"
              className="hbtn s"
              aria-label={`Eliminar ${name}`}
              title="Eliminar"
              onClick={onDelete}
            >
              <Trash2 size={16} />
            </button>
          ) : (
            <span className="slot" />
          )}
        </div>
      </td>
    </tr>
  )
}
