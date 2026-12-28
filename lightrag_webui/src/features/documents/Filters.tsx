import { Search } from 'lucide-react'
import { Card, Field, Segmented, SelectInput } from '@/components/ui'
import type { DocList } from '@/lib/types'
import { typeLabel } from './describe'
import { type ChangeView, ROWS, SORTS, type StatusFilter, STATUSES, type View } from './useView'

type Props = {
  view: View
  change: ChangeView
  list: DocList | null
  /** Lo que se está escribiendo: llega a la vista cuando se deja de teclear. */
  text: string
  onText: (text: string) => void
}

export function Filters({ view, change, list, text, onText }: Props) {
  const { type, status, sort, rows } = view
  const types = list?.types.map((t) => t.type) || []
  return (
    <Card p16>
      <div className="doc-filters">
        <Field id="d-q" label="Buscar en documentos">
          <div className="with-icon">
            <Search size={16} />
            <input
              id="d-q"
              type="search"
              className="input"
              value={text}
              onChange={(e) => onText(e.target.value)}
              placeholder="Nombre, ID o texto del documento"
              autoComplete="off"
            />
          </div>
        </Field>
        <SelectInput
          label="Tipo"
          value={type}
          onChange={(v) => change({ type: v })}
          options={[
            { value: '', label: 'Todos' },
            ...[...new Set([...types, ...(type ? [type] : [])])].map((t) => ({
              value: t,
              label: typeLabel(t)
            }))
          ]}
        />
        <SelectInput
          label="Ordenar por"
          value={sort}
          onChange={(v) => change({ sort: v === 'updated_at' ? '' : v })}
          options={SORTS}
        />
        <SelectInput
          label="Filas"
          value={rows}
          onChange={(v) => change({ rows: v === '10' ? '' : v })}
          options={ROWS}
        />
      </div>
      <div className="inline between">
        <Segmented<StatusFilter>
          label="Estado del documento"
          value={status}
          onChange={(v) => change({ status: v === 'all' ? '' : v })}
          items={STATUSES.map((s) => ({ ...s, n: list?.status_counts[s.value] ?? 0 }))}
        />
        <span className="small muted">Filtros guardados en la URL para compartir la vista</span>
      </div>
    </Card>
  )
}
