/** Lo que devuelve el servidor, con los mismos nombres que en la API. */

export type SetupStatus = {
  database: {
    connected: boolean
    error?: string | null
    url?: string | null
    can_create?: boolean
    server_version?: string
    pgvector_available?: boolean
    pgvector_version?: string
    host?: string
    latency_ms?: number
  }
  app_secret: boolean
  auth: { accounts: boolean; api_key: boolean }
  default_workspace: string
  ready_workspaces: string[]
  errors: Record<string, string>
  connections: Record<string, { state: string; summary: string }>
  needs_setup: boolean
  workspace_count: number
  service?: {
    version?: string
    max_upload_size?: number | null
    vector_index_type?: string
    hnsw_m?: number | null
    hnsw_ef?: number | null
    max_extract_input_tokens?: number | null
  }
}
export type StorageStatus = {
  database: SetupStatus['database']
  workspace: string
  tables: { table: string; rows: number; per_workspace: boolean }[]
  storages: Record<string, string> | null
}
export type ExtractionResult = {
  entities: { entity_name: string; entity_type: string; description: string }[]
  relationships: {
    src_id: string
    tgt_id: string
    keywords: string
    description: string
    weight?: number
  }[]
  ms: number
}
export type Workspace = {
  id: string
  description: string
  created_at?: string | null
  default: boolean
  ready: boolean
  error?: string | null
  rebuilding: boolean
  needs_reembed?: boolean
  entities: number
  relations: number
  documents: number
  embedding: { model?: string | null; dim?: string | null }
  inherits: boolean
}
export type SettingValue = {
  source: 'workspace' | 'global' | 'env' | 'default'
  value?: string | null
  set?: boolean
  hint?: string
  updated_at?: string | null
}
export type SettingsView = {
  workspace: string
  values: Record<string, SettingValue>
  app_secret: boolean
  error?: string
  reembed_required?: boolean
}
export type Connection = {
  id: string
  title: string
  state: string
  summary: string
  last_test?: TestResult | null
}
export type TestResult = {
  ok: boolean
  detail?: string
  error?: string
  status?: number | null
  ms?: number
  at?: string
  dim?: number
  sample?: string
}
export type Job = {
  id: string
  workspace?: string
  kind: string
  title: string
  status: string
  total: number
  done: number
  message: string
  detail: any
  created_at: string
  updated_at: string
}
export type ApiKey = {
  id: string
  name: string
  prefix: string
  workspace?: string | null
  scope: 'rw' | 'r'
  created_at: string
  last_used_at?: string | null
}
export type GraphNode = { id: string; labels: string[]; properties: Record<string, any> }
export type GraphEdge = {
  id: string
  type?: string
  source: string
  target: string
  properties: Record<string, any>
}
export type KnowledgeGraph = { nodes: GraphNode[]; edges: GraphEdge[] }
/** `relations` une a miembros entre sí; `external` sale hacia otras comunidades. `nodes` va de más a menos central. */
export type Community = {
  id: number
  name: string
  size: number
  relations: number
  external: number
  nodes: string[]
}
export type Analysis = {
  communities: Community[]
  modularity: number
  resolution: number
  /** sin ninguna relación · con relaciones pero sin grupo */
  isolated: number
  ungrouped: number
  degrees: Record<string, number>
  /** relaciones de cada entidad con otras de su misma comunidad */
  inside: Record<string, number>
}
/** `version` cambia cada vez que se escribe en el grafo. */
export type GraphStats = {
  entities: number
  relations: number
  types: { type: string; n: number }[]
  max_nodes: number
  version: string
}
export type SearchMode = 'exact' | 'semantic' | 'hybrid'
export type SearchScope = 'all' | 'entities' | 'relations' | 'documents' | 'chunks'
export type SearchOptions = {
  scope?: SearchScope
  mode?: SearchMode
  entity_type?: string
  community?: number
  resolution?: number
  limit?: number
  workspace?: string
}
type Match = { match: 'exact' | 'similar' }
export type SearchResult = {
  query: string
  mode: SearchMode
  counts: Record<string, number>
  semantic_error?: string
  entities: ({ id: string; type: string; description?: string; degree: number } & Match)[]
  relations: ({ src_id: string; tgt_id: string; keywords?: string; description?: string } & Match)[]
  documents: ({ id: string; file_path?: string; status?: string; chunks_count?: number } & Match)[]
  chunks: ({
    id: string
    full_doc_id?: string
    chunk_order_index?: number
    file_path?: string
    snippet?: string
  } & Match)[]
}

export type DocGroup = 'processed' | 'processing' | 'pending' | 'failed'
export type Doc = {
  id: string
  file_path: string
  status: string
  type: string
  content_summary?: string
  content_length?: number
  chunks_count?: number
  track_id?: string
  error_msg?: string
  chunk_method?: string
  chunk_opts?: string
  created_at: string
  updated_at: string
}
export type DocList = {
  documents: Doc[]
  workspace: { documents: number; chunks: number }
  status_counts: Record<DocGroup | 'all', number>
  types: { type: string; n: number }[]
  chunks: number
  pagination: { page: number; page_size: number; total_count: number; total_pages: number }
}
export type DocQuery = {
  q?: string
  status?: DocGroup | 'all'
  type?: string
  sort?: string
  page?: number
  page_size?: number
}
