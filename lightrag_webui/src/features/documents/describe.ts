/** Cómo se cuenta un documento: en qué punto está, cómo se partió y de qué tipo es. */
import type { Doc, DocGroup } from '@/lib/types'

export const groupOf = (status: string): DocGroup | 'deleting' =>
  status === 'processed' || status === 'failed' || status === 'pending' || status === 'deleting'
    ? status
    : 'processing'

/** Estrategias de fragmentación de LightRAG. `name` es su nombre en la API. */
export const STRATEGIES = [
  {
    value: 'F',
    name: 'fixed_token',
    label: 'F · Ventana de tokens fija',
    short: 'F · ventana fija'
  },
  {
    value: 'R',
    name: 'recursive_character',
    label: 'R · Recursiva por separadores',
    short: 'R · recursiva'
  },
  {
    value: 'V',
    name: 'semantic_vector',
    label: 'V · Semántica (con embeddings)',
    short: 'V · semántica'
  },
  {
    value: 'P',
    name: 'paragraph_semantic',
    label: 'P · Párrafos y tablas',
    short: 'P · párrafos y tablas'
  }
]

/** Cómo se partió un documento ya leído: «F · ventana fija, 1200 tokens». */
export function chunkingOf(doc: Doc) {
  if (!doc.chunk_method) return ''
  const size = /size=(\d+)/.exec(doc.chunk_opts || '')?.[1]
  const strategy = STRATEGIES.find(({ name }) => name === doc.chunk_method)?.short
  return [strategy || doc.chunk_method, size && `${size} tokens`].filter(Boolean).join(', ')
}

export const TYPES: Record<string, string> = {
  pdf: 'PDF',
  md: 'Markdown',
  mdx: 'Markdown',
  json: 'JSON',
  csv: 'CSV',
  docx: 'Word',
  doc: 'Word',
  xlsx: 'Excel',
  pptx: 'PowerPoint',
  txt: 'Texto',
  html: 'HTML',
  htm: 'HTML',
  texto: 'Texto insertado'
}

export const typeLabel = (t: string) =>
  TYPES[t] ? `${TYPES[t]}${t === 'texto' ? '' : ` (.${t})`}` : `.${t}`
