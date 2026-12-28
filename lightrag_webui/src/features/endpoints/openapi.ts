import { useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api'
import { errText } from '@/lib/errors'
import { COMPAT, type Entry, FIELDS, type Group, OWN } from './catalog'

/** Quién puede llamar: cualquiera, una sesión de la interfaz, una clave de solo lectura o solo una con escritura. */
export type Access = 'public' | 'session' | 'read' | 'write'
export type Input = {
  name: string
  type: string
  /** Valor por defecto tal y como se enseña; sin él, el campo no tiene. */
  fallback?: string
  required: boolean
  text: string
  options?: string[]
  /** Los textos libres ocupan todo el ancho en la prueba. */
  short: boolean
}
export type Body = { type: string; fields: Input[]; sample: unknown; full?: unknown }
export type Reply = { type: string; model?: string; fields: [string, string][]; sample: unknown }
export type Op = {
  id: string
  method: string
  path: string
  group: string
  isNew: boolean
  access: Access
  summary: string
  about: string
  /** Descripción que trae LightRAG, en inglés. */
  original?: string
  /** Enlace a una página, no una llamada. */
  external?: boolean
  route: Input[]
  query: Input[]
  body?: Body
  reply: Reply
  /** Valores de la ruta y de la consulta con los que empieza la prueba. */
  initial: Record<string, string>
  conflict?: [string, string]
}
export type OpGroup = { title: string; column: 0 | 1; isNew: boolean; ops: Op[] }

const AUTH_PARAMS = new Set(['api_key_header_value', 'token'])
const READ_POST = new Set([
  '/query',
  '/query/stream',
  '/query/data',
  '/documents/paginated',
  '/api/chat',
  '/api/generate',
  '/search',
  '/graph/subgraph'
])

export function accessOf(method: string, path: string): Access {
  if (['/health', '/auth-status', '/login', '/docs'].includes(path) || path.startsWith('/ui/'))
    return 'public'
  if (/^\/(api-keys|connections|settings|setup)(\/|$)/.test(path)) return 'session'
  if (path.startsWith('/workspaces') && (method !== 'GET' || path.endsWith('/settings')))
    return 'session'
  return method === 'GET' || READ_POST.has(path) ? 'read' : 'write'
}

/** Rutas que trabajan con los datos de un workspace y lo eligen con la cabecera. */
export const usesWorkspace = (path: string) =>
  !/^\/(workspaces|api-keys|settings|setup|connections|jobs|login|auth|ui|docs|health)/.test(
    path
  ) && !/^\/(api\/(version|tags|ps)|graph\/import\/)/.test(path)

/** Miles separados por un espacio, para no confundirlos con decimales. */
export const thousands = (n: number) =>
  Math.abs(n) < 10000 ? String(n) : n.toLocaleString('es-ES').replace(/\./g, '\u00a0')

export function resolve(spec: any, schema: any): any {
  let cur = schema
  for (let i = 0; i < 8 && cur?.$ref; i++) {
    cur = String(cur.$ref)
      .replace(/^#\//, '')
      .split('/')
      .reduce((o: any, k) => o?.[k], spec)
  }
  return cur || {}
}

/** Las variantes de un campo opcional sin la que solo dice que puede ser null. */
const variants = (spec: any, schema: any): any[] => {
  const s = resolve(spec, schema)
  const all = s.anyOf || s.oneOf
  return all ? all.map((x: any) => resolve(spec, x)).filter((x: any) => x.type !== 'null') : [s]
}
const range = (min?: number, max?: number) =>
  min !== undefined && max !== undefined
    ? `${thousands(min)}–${thousands(max)}`
    : min !== undefined
      ? `mín. ${thousands(min)}`
      : max !== undefined
        ? `máx. ${thousands(max)}`
        : ''

/** Tipo de un campo con sus límites: «integer · 1–1000», «string[] · máx. 64», «asc · desc». */
export function typeText(spec: any, schema: any, limits = true): string {
  const parts = variants(spec, schema).map((s) => {
    if (s.enum) return s.enum.join(' · ')
    if (s.type === 'array')
      return [`${typeText(spec, s.items || {}, false)}[]`, limits && range(undefined, s.maxItems)]
        .filter(Boolean)
        .join(' · ')
    if (s.type === 'integer' || s.type === 'number')
      return [s.type, limits && range(s.minimum ?? s.exclusiveMinimum, s.maximum)]
        .filter(Boolean)
        .join(' · ')
    if (s.format === 'binary') return 'archivo'
    return s.type || (s.properties ? 'object' : 'any')
  })
  return [...new Set(parts)].join(' | ') || 'null'
}

/** Ejemplo sacado del esquema, para lo que el catálogo no trae. Solo lleva los campos obligatorios. */
export function sampleOf(spec: any, schema: any, depth = 0): any {
  const s = variants(spec, schema)[0] || {}
  if (s.example !== undefined) return s.example
  if (s.examples?.length) return s.examples[0]
  if (s.default !== undefined && s.default !== null) return s.default
  if (s.enum) return s.enum[0]
  if (depth > 4) return null
  if (s.type === 'string') return ''
  if (s.type === 'integer' || s.type === 'number') return s.minimum ?? 0
  if (s.type === 'boolean') return false
  if (s.type === 'array') return [sampleOf(spec, s.items || {}, depth + 1)]
  const props: [string, any][] = Object.entries(s.properties || {})
  return Object.fromEntries(
    props
      .filter(([k]) => (s.required || []).includes(k))
      .map(([k, v]) => [k, sampleOf(spec, v, depth + 1)])
  )
}

/** De qué está hecho un campo de la respuesta: sus claves si es un objeto o una lista de objetos, y si no, su tipo. */
const MAX_KEYS = 6
const keysOf = (keys: string[]) =>
  keys.slice(0, MAX_KEYS).join(', ') + (keys.length > MAX_KEYS ? '…' : '')
function partsOf(spec: any, schema: any): string {
  const [s] = variants(spec, schema)
  const inner = s?.type === 'array' ? variants(spec, s.items || {})[0] : s
  const keys = Object.keys(inner?.properties || {})
  return keys.length ? keysOf(keys) : typeText(spec, schema, false)
}
function partsOfSample(value: unknown): string {
  if (Array.isArray(value) && !value.length) return 'lista'
  const inner = Array.isArray(value) ? value[0] : value
  if (inner && typeof inner === 'object') return keysOf(Object.keys(inner)) || 'object'
  const type =
    inner === undefined || inner === null
      ? 'any'
      : typeof inner === 'number'
        ? Number.isInteger(inner)
          ? 'integer'
          : 'number'
        : typeof inner
  return Array.isArray(value) ? `${type}[]` : type
}

const shown = (v: unknown) => (typeof v === 'string' ? v || '""' : JSON.stringify(v))

function input(
  spec: any,
  name: string,
  schema: any,
  required: boolean,
  text: string | undefined
): Input {
  const kinds = variants(spec, schema)
  const only = kinds.length === 1 ? kinds[0] : undefined
  const outer = resolve(spec, schema)
  const nullable = kinds.length < (outer.anyOf || outer.oneOf || [0]).length
  return {
    name,
    required,
    type: typeText(spec, schema),
    text: text || '',
    fallback:
      outer.default !== undefined
        ? shown(outer.default)
        : !required && nullable
          ? 'null'
          : !required && outer.type === 'array'
            ? '[]'
            : undefined,
    options: only?.enum?.map(String) ?? (only?.type === 'boolean' ? ['true', 'false'] : undefined),
    short: only?.type !== 'string' || Boolean(only?.enum)
  }
}

function read(
  spec: any,
  method: string,
  path: string,
  group: string,
  isNew: boolean,
  entry: Entry
): Op | undefined {
  const raw = spec.paths?.[path]?.[method.toLowerCase()]
  if (!raw) return undefined
  // Las rutas nuevas se describen en el servidor, en español; las de LightRAG, en el catálogo.
  const textOf = (name: string, own?: string) =>
    entry.f?.[name] ?? (isNew ? own || FIELDS[name] : FIELDS[name] || own)
  const params: any[] = (raw.parameters || [])
    .map((p: any) => resolve(spec, p))
    .filter((p: any) => !AUTH_PARAMS.has(p.name))
  const inputs = (where: string) =>
    params
      .filter((p) => p.in === where)
      .map((p) =>
        input(
          spec,
          p.name,
          p.schema || {},
          Boolean(p.required),
          textOf(p.name, p.description || p.schema?.description)
        )
      )

  let body: Body | undefined
  const content = raw.requestBody && resolve(spec, raw.requestBody).content
  if (content) {
    const [type] = Object.keys(content)
    const schema = resolve(spec, content[type].schema || {})
    const fields = Object.entries<any>(schema.properties || {}).map(([k, v]) =>
      input(
        spec,
        k,
        v,
        (schema.required || []).includes(k),
        textOf(k, resolve(spec, v).description || v.description)
      )
    )
    body = {
      type,
      fields,
      sample: entry.b ?? (type === 'application/json' ? sampleOf(spec, schema) : undefined),
      full: entry.x
    }
  } else if (entry.fields) {
    const fields = entry.fields.map(([name, type, fallback, text]) => ({
      name,
      type,
      text,
      required: fallback === '—',
      fallback: fallback === '—' ? undefined : fallback,
      short: true
    }))
    body = { type: 'application/json', fields, sample: entry.b }
  }

  const ok = resolve(spec, raw.responses?.['200'] || {}).content || {}
  // Con varios formatos manda el propio de la ruta, no el JSON genérico.
  const okType =
    Object.keys(ok).find((t) => t !== 'application/json') ||
    Object.keys(ok)[0] ||
    'application/json'
  const okSchema = resolve(spec, ok[okType]?.schema || {})
  const reply: Reply = {
    type: okType,
    model: okSchema.properties ? okSchema.title : undefined,
    fields: okSchema.properties
      ? Object.entries(okSchema.properties).map(([k, v]) => [k, partsOf(spec, v)])
      : entry.ok && typeof entry.ok === 'object' && !Array.isArray(entry.ok)
        ? Object.entries(entry.ok).map(([k, v]) => [k, partsOfSample(v)])
        : [],
    sample: entry.ok
  }
  return {
    id: `${method} ${path}`,
    method,
    path,
    group,
    isNew,
    access: accessOf(method, path),
    summary: entry.s ?? raw.summary ?? '',
    about: entry.d ?? (isNew ? raw.description : '') ?? '',
    original: isNew ? undefined : raw.description,
    route: inputs('path'),
    query: inputs('query'),
    body,
    reply,
    initial: entry.t || {},
    conflict: entry.c
  }
}

const DOCS: Op = {
  id: 'GET /docs',
  method: 'GET',
  path: '/docs',
  group: 'Servidor y acceso',
  isNew: false,
  access: 'public',
  external: true,
  summary: 'Documentación Swagger',
  about: '',
  route: [],
  query: [],
  reply: { type: 'text/html', fields: [], sample: undefined },
  initial: {}
}

/** Los endpoints de la especificación en el orden del catálogo. Lo que el catálogo no conozca sale al final, para no esconder nada. */
export function readSpec(spec: any): OpGroup[] {
  const seen = new Set<string>(['GET /', 'GET /webui', 'GET /redoc'])
  const block = (groups: Group[], isNew: boolean): OpGroup[] =>
    groups.map(({ title, column, ops }) => ({
      title,
      column,
      isNew,
      ops: Object.entries(ops)
        .flatMap(([id, entry]) => {
          const [method, path] = id.split(' ')
          seen.add(id)
          return read(spec, method, path, title, isNew, entry) ?? []
        })
        .concat(title === DOCS.group ? DOCS : [])
    }))
  const out = [...block(COMPAT, false), ...block(OWN, true)]
  const rest: Op[] = []
  for (const [path, item] of Object.entries<any>(spec.paths || {})) {
    for (const verb of ['get', 'post', 'put', 'patch', 'delete']) {
      const id = `${verb.toUpperCase()} ${path}`
      if (!item[verb] || seen.has(id)) continue
      const op = read(
        spec,
        verb.toUpperCase(),
        path,
        'Otros',
        (item[verb].tags || []).includes('graphrag'),
        {}
      )
      if (op) rest.push(op)
    }
  }
  for (const isNew of [false, true])
    out.push({ title: 'Otros', column: 0, isNew, ops: rest.filter((op) => op.isNew === isNew) })
  return out.filter((g) => g.ops.length)
}

let cache: any = null
export function useSpec() {
  const [spec, setSpec] = useState<any>(cache)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (cache) return
    api
      .openapi()
      .then((s) => {
        cache = s
        setSpec(s)
      })
      .catch((e) => setError(errText(e)))
  }, [])
  const groups = useMemo(() => (spec ? readSpec(spec) : []), [spec])
  return { groups, loading: !spec && !error, error }
}
