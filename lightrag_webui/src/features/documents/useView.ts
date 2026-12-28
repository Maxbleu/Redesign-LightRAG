import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { DocGroup } from '@/lib/types'

export type StatusFilter = DocGroup | 'all'
export const STATUSES: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'processed', label: 'Procesados' },
  { value: 'processing', label: 'Procesando' },
  { value: 'pending', label: 'Pendientes' },
  { value: 'failed', label: 'Fallidos' }
]
export const SORTS = [
  { value: 'updated_at', label: 'Actualizado (reciente)' },
  { value: 'created_at', label: 'Creado (reciente)' },
  { value: 'file_path', label: 'Nombre' },
  { value: 'content_length', label: 'Caracteres' },
  { value: 'chunks_count', label: 'Fragmentos' }
]
export const ROWS = ['10', '20', '50', '100']

/** Los filtros y el documento abierto viven en la URL: la vista se comparte copiando la dirección. */
export function useView() {
  const [params, setParams] = useSearchParams()
  const one = (key: string, known: string[], otherwise: string) =>
    known.includes(params.get(key) || '') ? params.get(key)! : otherwise
  const view = {
    q: params.get('q') || '',
    type: params.get('type') || '',
    doc: params.get('doc') || '',
    status: one(
      'status',
      STATUSES.map((s) => s.value),
      'all'
    ) as StatusFilter,
    sort: one(
      'sort',
      SORTS.map((s) => s.value),
      'updated_at'
    ),
    rows: one('rows', ROWS, '10'),
    page: Math.max(1, Math.floor(Number(params.get('page'))) || 1)
  }
  const change = useCallback(
    (next: Partial<Record<keyof typeof view, string>>) =>
      setParams(
        (old) => {
          const out = new URLSearchParams(old)
          // cambiar un filtro vuelve a la primera página
          if (!('page' in next) && !('doc' in next)) out.delete('page')
          for (const [key, value] of Object.entries(next)) {
            if (value) out.set(key, value)
            else out.delete(key)
          }
          return out
        },
        { replace: true }
      ),
    [setParams]
  )
  return [view, change] as const
}

export type View = ReturnType<typeof useView>[0]
export type ChangeView = ReturnType<typeof useView>[1]
