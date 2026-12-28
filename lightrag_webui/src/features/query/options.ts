/** Modos y parámetros de consulta de LightRAG. Cada workspace guarda los suyos como predeterminados. */
import { api } from '@/lib/api'

export const MODES = [
  { id: 'naive', text: 'Solo búsqueda vectorial de fragmentos. Sin grafo.' },
  { id: 'local', text: 'Entidades relevantes y su vecindario.' },
  { id: 'global', text: 'Relaciones y conocimiento global del grafo.' },
  { id: 'hybrid', text: 'Combina local y global.' },
  { id: 'mix', text: 'Grafo y fragmentos vectoriales. Por defecto.' },
  { id: 'bypass', text: 'Sin recuperación: va directo al LLM.' }
]

export const isMode = (mode?: string | null): mode is string => MODES.some(({ id }) => id === mode)

export type QueryOptions = {
  top_k: number
  chunk_top_k: number
  max_entity_tokens: number
  max_relation_tokens: number
  max_total_tokens: number
  response_type: string
  enable_rerank: boolean
  include_references: boolean
  only_need_context: boolean
  stream: boolean
  user_prompt: string
  /** Palabras clave de alto y bajo nivel escritas a mano, separadas por comas. */
  hl: string
  ll: string
}

export const DEFAULTS: QueryOptions = {
  top_k: 40,
  chunk_top_k: 20,
  max_entity_tokens: 6000,
  max_relation_tokens: 8000,
  max_total_tokens: 30000,
  response_type: 'Multiple Paragraphs',
  enable_rerank: true,
  include_references: true,
  only_need_context: false,
  stream: true,
  user_prompt: '',
  hl: '',
  ll: ''
}

/** Los límites son también variables de LightRAG: así valen para las llamadas a la API y no solo aquí. */
const LIMITS = {
  top_k: 'TOP_K',
  chunk_top_k: 'CHUNK_TOP_K',
  max_entity_tokens: 'MAX_ENTITY_TOKENS',
  max_relation_tokens: 'MAX_RELATION_TOKENS',
  max_total_tokens: 'MAX_TOTAL_TOKENS'
} as const
const limits = Object.entries(LIMITS) as [keyof typeof LIMITS, string][]

const scopeOf = (ws: string) => ws || '_global'

/** Los predeterminados del workspace. Sin `mode` si nunca se ha guardado ninguno. */
export async function loadOptions(ws: string): Promise<{ options: QueryOptions; mode?: string }> {
  const { values } = await api.settings(scopeOf(ws))
  let saved: Partial<QueryOptions> & { mode?: string } = {}
  try {
    saved = JSON.parse(values.UI_QUERY_DEFAULTS?.value || '{}')
  } catch {
    /* no es un JSON: valen los de siempre */
  }
  const { mode, ...rest } = saved
  const options = { ...DEFAULTS, ...rest }
  for (const [option, name] of limits) {
    const value = values[name]?.value
    if (value) options[option] = Number(value)
  }
  return { options, mode: isMode(mode) ? mode : undefined }
}

export function saveOptions(ws: string, options: QueryOptions, mode: string) {
  return api.saveSettings(scopeOf(ws), {
    UI_QUERY_DEFAULTS: JSON.stringify({ ...options, mode }),
    ...Object.fromEntries(limits.map(([option, name]) => [name, options[option]]))
  })
}

export const some = (list?: string[]) => (list?.length ? list : undefined)

const words = (text: string) =>
  text
    .split(',')
    .map((word) => word.trim())
    .filter(Boolean)

/** Cuerpo de POST /query. Lo que queda sin definir no se manda. */
export function queryBody(
  query: string,
  mode: string,
  { hl, ll, stream, ...options }: QueryOptions
) {
  return {
    ...options,
    query,
    mode,
    only_need_context: options.only_need_context || undefined,
    user_prompt: options.user_prompt || undefined,
    hl_keywords: some(words(hl)),
    ll_keywords: some(words(ll))
  }
}
