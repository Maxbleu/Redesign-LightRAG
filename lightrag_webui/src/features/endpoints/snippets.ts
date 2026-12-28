import type { Op } from './openapi'

/** Lo que hay escrito en la prueba, que es también lo que enseña el código. */
export type Call = {
  /** Valores de la ruta y de la consulta, por nombre. */
  values: Record<string, string>
  /** Cuerpo JSON tal y como se ha escrito. */
  body: string
  /** Campos de un formulario. */
  form: Record<string, string>
  workspace: string
}
export type Language = 'curl' | 'n8n' | 'python'

/** JSON que deja en una línea lo que cabe y despliega lo demás. */
export function pretty(value: unknown, width = 72, indent = 0): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  const list = Array.isArray(value)
  const items = list
    ? value.map((v) => [null, v] as const)
    : Object.entries(value).filter(([, v]) => v !== undefined)
  const [open, close] = list ? ['[', ']'] : ['{', '}']
  if (!items.length) return open + close
  const line = (deep: number, w: number) =>
    items.map(([k, v]) => `${k === null ? '' : `${JSON.stringify(k)}: `}${pretty(v, w, deep)}`)
  const flat = `${open}${line(0, Infinity).join(', ')}${close}`
  if (indent + flat.length <= width) return flat
  const pad = ' '.repeat(indent + 2)
  return `${open}\n${line(indent + 2, width)
    .map((x) => pad + x)
    .join(',\n')}\n${' '.repeat(indent)}${close}`
}

/** El mismo valor escrito en Python: True, False y None en lugar de true, false y null. */
export function python(value: unknown): string {
  if (value === null || value === undefined) return 'None'
  if (typeof value === 'boolean') return value ? 'True' : 'False'
  if (Array.isArray(value)) return `[${value.map(python).join(', ')}]`
  if (typeof value === 'object')
    return `{${Object.entries(value)
      .map(([k, v]) => `${JSON.stringify(k)}: ${python(v)}`)
      .join(', ')}}`
  return JSON.stringify(value)
}

const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}
const quoted = (text: string) => text.replace(/'/g, "'\\''")

export const pathOf = (
  op: Op,
  values: Call['values'],
  encode: (v: string) => string = encodeURIComponent
) => op.path.replace(/\{(\w+)\}/g, (_, name) => (values[name] ? encode(values[name]) : `<${name}>`))
/** Parámetros de consulta escritos o que hay que rellenar sí o sí. */
export const queryOf = (op: Op, values: Call['values']): [string, string][] =>
  op.query
    .filter((p) => values[p.name] || p.required)
    .map((p) => [p.name, values[p.name] || `<${p.name}>`])

export function snippet(language: Language, op: Op, call: Call, base: string): string {
  const url = base + pathOf(op, call.values)
  const query = queryOf(op, call.values)
  const full = query.length
    ? `${url}?${query.map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/%3C|%3E/g, decodeURIComponent)}`).join('&')}`
    : url
  const credential =
    op.access === 'public'
      ? undefined
      : op.access === 'session'
        ? ['Authorization', 'Bearer <token>']
        : ['X-API-Key', '<tu-clave>']
  const headers = [
    ...(credential ? [credential] : []),
    ...(call.workspace ? [['LIGHTRAG-WORKSPACE', call.workspace]] : [])
  ]
  const json = op.body?.type === 'application/json'
  const upload = op.body?.type.startsWith('multipart')
  const form =
    op.body && !json && !upload
      ? op.body.fields
          .filter((f) => f.required || call.form[f.name])
          .map((f) => [
            f.name,
            f.name === 'password' ? '<tu-contraseña>' : call.form[f.name] || `<${f.name}>`
          ])
      : []
  const data = json ? parsed(call.body) : undefined
  const text = data === undefined ? call.body.trim() : JSON.stringify(data)

  if (language === 'curl') {
    const flags = op.method === 'GET' ? (query.length ? '-G ' : '') : `-X ${op.method} `
    return [
      `curl ${flags}"${op.method === 'GET' ? url : full}"`,
      ...headers.map(([k, v]) => `-H "${k}: ${v}"`),
      ...(op.method === 'GET' ? query.map(([k, v]) => `--data-urlencode "${k}=${v}"`) : []),
      ...(json
        ? ['-H "Content-Type: application/json"', `-d '${quoted(text)}'`]
        : upload
          ? ['-F "file=@informe.pdf"']
          : form.map(([k, v]) => `--data-urlencode "${k}=${v}"`))
    ].join(' \\\n  ')
  }
  if (language === 'python') {
    const lines = [
      `"${url}",`,
      ...(query.length ? [`params=${python(Object.fromEntries(query))},`] : []),
      ...(headers.length ? [`headers=${python(Object.fromEntries(headers))},`] : []),
      ...(json
        ? [`json=${data === undefined ? '{}' : python(data)},`]
        : upload
          ? ['files={"file": open("informe.pdf", "rb")},']
          : form.length
            ? [`data=${python(Object.fromEntries(form))},`]
            : []),
      'timeout=120,'
    ]
    return `import requests\n\nr = requests.${op.method.toLowerCase()}(\n    ${lines.join('\n    ')}\n)\nr.raise_for_status()\nprint(r.${op.reply.type === 'application/json' ? 'json()' : 'text'})`
  }
  return [
    'Nodo: HTTP Request',
    `Method: ${op.method}`,
    `URL: ${url}`,
    ...(credential
      ? [`Authentication: Header Auth\n  Name: ${credential[0]}\n  Value: ${credential[1]}`]
      : []),
    ...(query.length
      ? [`Send Query Parameters\n${query.map(([k, v]) => `  ${k} = ${v}`).join('\n')}`]
      : []),
    ...(call.workspace ? [`Send Headers\n  LIGHTRAG-WORKSPACE = ${call.workspace}`] : []),
    ...(json
      ? [`Send Body: JSON\n${data === undefined ? text : pretty(data, 44)}`]
      : upload
        ? ['Send Body: Form-Data\n  file = n8n Binary File']
        : form.length
          ? [`Send Body: Form Urlencoded\n${form.map(([k, v]) => `  ${k} = ${v}`).join('\n')}`]
          : [])
  ].join('\n')
}
