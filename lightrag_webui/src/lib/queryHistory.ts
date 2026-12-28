/** Preguntas recientes de cada workspace, guardadas en este navegador. */
import { local } from './storage'

const PREFIX = 'GR-QUERY-HISTORY-'
const MAX = 20

export type PastQuery = { q: string; mode: string; at: number }

export const readHistory = (ws: string) => local.getJson<PastQuery[]>(PREFIX + ws, [])

/** Añade la pregunta al principio, sin repetirla, y devuelve la lista que queda. */
export function addToHistory(ws: string, query: PastQuery): PastQuery[] {
  const others = readHistory(ws).filter((past) => past.q !== query.q || past.mode !== query.mode)
  const recent = [query, ...others].slice(0, MAX)
  local.setJson(PREFIX + ws, recent)
  return recent
}

export function clearHistory() {
  for (const key of local.keys()) if (key.startsWith(PREFIX)) local.remove(key)
}
