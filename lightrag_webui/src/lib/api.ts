/** Todas las llamadas al servidor. Cada función es una ruta; el detalle está en docs/api.md. */
import { http } from './http'
import type {
  Analysis,
  ApiKey,
  Connection,
  DocList,
  DocQuery,
  ExtractionResult,
  GraphStats,
  Job,
  KnowledgeGraph,
  SearchOptions,
  SearchResult,
  SettingsView,
  SetupStatus,
  StorageStatus,
  TestResult,
  Workspace
} from './types'

type Params = Record<string, any>

async function get<T = any>(url: string, params?: Params, headers?: Record<string, string>) {
  return (await http.get<T>(url, { params, headers })).data
}
async function post<T = any>(url: string, body?: unknown, params?: Params) {
  return (await http.post<T>(url, body, { params })).data
}
async function put<T = any>(url: string, body?: unknown) {
  return (await http.put<T>(url, body)).data
}
async function del<T = any>(url: string, params?: Params, body?: unknown) {
  return (await http.delete<T>(url, { params, data: body })).data
}

/** Rutas propias de este proyecto (`lightrag/api/graphrag`). */
export const api = {
  setup: () => get<SetupStatus>('/setup/status'),
  storage: (workspace?: string) => get<StorageStatus>('/storage/status', { workspace }),
  workspaces: () => get<{ workspaces: Workspace[]; default: string }>('/workspaces'),
  createWorkspace: (id: string, description = '') =>
    post<{ id: string; ready: boolean; error?: string }>('/workspaces', { id, description }),
  updateWorkspace: (id: string, description: string) => put(`/workspaces/${id}`, { description }),
  clearWorkspace: (id: string) =>
    post<{ workspace: string; deleted_rows: Record<string, number> }>(
      `/workspaces/${id}/clear`,
      undefined,
      { confirm: id }
    ),
  deleteWorkspace: (id: string) => del(`/workspaces/${id}`, { confirm: id }),
  reembed: (id: string) => post<Job>(`/workspaces/${id}/reembed`),
  exportWorkspace: (id: string) => get<any>(`/workspaces/${id}/export`),
  settings: (ws: string) => get<SettingsView>(`/workspaces/${ws}/settings`),
  settingsSchema: () =>
    get<{
      settings: {
        key: string
        group: string
        kind: string
        secret: boolean
        options: string[]
        vector_space: boolean
        ui_only: boolean
      }[]
    }>('/settings/schema'),
  saveSettings: (ws: string, values: Record<string, any>) =>
    put<SettingsView>(`/workspaces/${ws}/settings`, { values }),
  connections: (workspace?: string) =>
    get<{ workspace: string; connections: Connection[] }>('/connections', { workspace }),
  testConnection: async (
    id: string,
    workspace?: string,
    values: Record<string, any> = {},
    signal?: AbortSignal
  ) => {
    const { data } = await http.post<TestResult>(
      '/connections/test',
      { id, workspace, values },
      { signal }
    )
    return data
  },
  jobs: (workspace?: string) => get<{ jobs: Job[] }>('/jobs', { workspace }),
  job: (id: string) => get<Job>(`/jobs/${id}`),
  cancelJob: (id: string) => post(`/jobs/${id}/cancel`),
  importGraph: (body: any) => post<any>('/graph/import', body),
  apiKeys: () => get<{ keys: ApiKey[] }>('/api-keys'),
  createKey: (name: string, workspace: string | null, scope: 'rw' | 'r') =>
    post<{ key: ApiKey; secret: string }>('/api-keys', { name, workspace, scope }),
  revokeKey: (id: string) => del(`/api-keys/${id}`),
  search: (q: string, { workspace, ...options }: SearchOptions = {}) =>
    get<SearchResult>(
      '/search',
      { q, ...options },
      workspace ? { 'LIGHTRAG-WORKSPACE': workspace } : undefined
    ),
  communities: (resolution = 1) =>
    get<Analysis>('/graph/communities', { resolution, degrees: true }),
  subgraph: (entities: string[]) =>
    post<KnowledgeGraph & { missing: string[] }>('/graph/subgraph', { entities }),
  documents: (query: DocQuery) => get<DocList>('/documents/list', query),
  documentText: (id: string) =>
    get<{ id: string; file_path: string; content: string }>(
      `/documents/${encodeURIComponent(id)}/text`
    ),
  extractionTest: (text: string) => post<ExtractionResult>('/extraction/test', { text }),
  stats: () => get<GraphStats>('/graph/stats'),
  openapi: () => get<any>('/openapi.json')
}

/** Rutas originales de LightRAG. */
export const lightrag = {
  health: () => get<any>('/health'),
  graphs: (label: string, max_depth: number, max_nodes: number) =>
    get<KnowledgeGraph>('/graphs', { label, max_depth, max_nodes }),
  popularLabels: (limit = 20) => get<string[]>('/graph/label/popular', { limit }),
  searchLabels: (q: string, limit = 20) => get<string[]>('/graph/label/search', { q, limit }),
  editEntity: (
    entity_name: string,
    updated_data: Record<string, any>,
    allow_rename = true,
    allow_merge = false
  ) => post('/graph/entity/edit', { entity_name, updated_data, allow_rename, allow_merge }),
  deleteEntity: (entity_name: string) => del('/graph/entity/delete', undefined, { entity_name }),
  mergeEntities: (entities_to_change: string[], entity_to_change_into: string) =>
    post('/graph/entities/merge', { entities_to_change, entity_to_change_into }),
  createEntity: (entity_name: string, entity_data: Record<string, any>) =>
    post('/graph/entity/create', { entity_name, entity_data }),
  pipeline: () => get<any>('/documents/pipeline_status'),
  cancelPipeline: () => post('/documents/cancel_pipeline'),
  scan: () => post('/documents/scan'),
  insertText: (text: string, file_source?: string, strategy?: string) =>
    post('/documents/text', { text, file_source, ...(strategy ? { chunking: { strategy } } : {}) }),
  reprocessFailed: () => post('/documents/reprocess_failed'),
  clearQueryCache: () => del<{ deleted: number }>('/documents/query_cache'),
  deleteDocs: (doc_ids: string[], delete_file = false) =>
    del('/documents/delete_document', undefined, { doc_ids, delete_file }),
  upload: async (file: File, onProgress?: (pct: number) => void) => {
    const form = new FormData()
    form.append('file', file)
    const { data } = await http.post('/documents/upload', form, {
      onUploadProgress: (e) => onProgress?.(e.total ? Math.round((e.loaded * 100) / e.total) : 0)
    })
    return data
  },
  supportedTypes: () =>
    get<{ supported_extensions: string[]; engines: Record<string, string[]> }>(
      '/documents/supported_file_types'
    ),
  query: (body: any) => post<any>('/query', body),
  queryData: (body: any) => post<any>('/query/data', body)
}
