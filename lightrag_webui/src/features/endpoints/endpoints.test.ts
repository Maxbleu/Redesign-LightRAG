import { describe, expect, test } from 'bun:test'
import { accessOf, type Op, readSpec, thousands, typeText, usesWorkspace } from './openapi'
import { type Call, pathOf, pretty, python, queryOf, snippet } from './snippets'

const json = (schema: unknown) => ({ content: { 'application/json': { schema } } })
const spec = {
  components: {
    schemas: {
      Pregunta: {
        type: 'object',
        required: ['query'],
        properties: {
          query: { type: 'string', minLength: 3 },
          top_k: { anyOf: [{ type: 'integer', minimum: 1 }, { type: 'null' }] },
          mode: { enum: ['local', 'mix'], default: 'mix' }
        }
      }
    }
  },
  paths: {
    '/query': {
      post: {
        requestBody: json({ $ref: '#/components/schemas/Pregunta' }),
        responses: { 200: json({ type: 'object', properties: { response: { type: 'string' } } }) }
      }
    },
    '/documents/{doc_id}/text': {
      get: {
        parameters: [{ name: 'doc_id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: json({ type: 'object' }) }
      }
    },
    '/ruta/nueva': {
      get: {
        summary: 'New one',
        parameters: [
          {
            name: 'n',
            in: 'query',
            schema: { type: 'integer', minimum: 1, maximum: 100000, default: 5 }
          }
        ],
        responses: { 200: json({}) }
      }
    }
  }
}
const ops = readSpec(spec).flatMap((g) => g.ops.map((op) => ({ ...op, title: g.title })))
const find = (path: string) => ops.find((op) => op.path === path)!
const call = (part: Partial<Call> = {}): Call => ({
  values: {},
  body: '',
  form: {},
  workspace: '',
  ...part
})

describe('lectura de la especificación', () => {
  test('una ruta que el catálogo no conoce sale igualmente, aparte', () => {
    expect(find('/ruta/nueva').title).toBe('Otros')
    expect(find('/ruta/nueva').summary).toBe('New one')
    expect(find('/query').title).not.toBe('Otros')
  })

  test('los campos opcionales enseñan su límite y su valor por defecto', () => {
    const fields = Object.fromEntries(find('/query').body!.fields.map((f) => [f.name, f]))
    expect(fields.query.required).toBe(true)
    expect(fields.top_k).toMatchObject({
      type: 'integer · mín. 1',
      fallback: 'null',
      required: false
    })
    expect(fields.mode).toMatchObject({ options: ['local', 'mix'], fallback: 'mix' })
    expect(find('/ruta/nueva').query[0].type).toBe('integer · 1–100\u00a0000')
  })

  test('los miles solo se separan a partir de cinco cifras', () => {
    expect([thousands(1000), thousands(32000)]).toEqual(['1000', '32\u00a0000'])
    expect(typeText(spec, { type: 'array', items: { type: 'string' }, maxItems: 64 })).toBe(
      'string[] · máx. 64'
    )
  })

  test('cada llamada dice qué clave necesita', () => {
    expect(
      [
        'GET /health',
        'GET /graphs',
        'POST /query',
        'POST /graph/import',
        'GET /workspaces',
        'POST /workspaces',
        'GET /workspaces/{ws}/settings',
        'GET /api-keys'
      ].map((id) => {
        const [method, path] = id.split(' ')
        return accessOf(method, path)
      })
    ).toEqual(['public', 'read', 'read', 'write', 'read', 'session', 'session', 'session'])
    expect([
      usesWorkspace('/graphs'),
      usesWorkspace('/graph/import'),
      usesWorkspace('/graph/import/{jid}'),
      usesWorkspace('/workspaces')
    ]).toEqual([true, true, false, false])
  })
})

describe('código de ejemplo', () => {
  const query = find('/query')
  const body = '{"query": "¿Quién ganó en Mónaco?", "stream": false, "top_k": null}'

  test('lo que falta por rellenar se ve en la dirección', () => {
    const op = find('/documents/{doc_id}/text')
    expect(pathOf(op, {})).toBe('/documents/<doc_id>/text')
    expect(pathOf(op, { doc_id: 'doc a/b' })).toBe('/documents/doc%20a%2Fb/text')
    expect(queryOf(find('/ruta/nueva'), {})).toEqual([])
    expect(queryOf(find('/ruta/nueva'), { n: '3' })).toEqual([['n', '3']])
  })

  test('cURL protege los apóstrofos del cuerpo', () => {
    const text = snippet(
      'curl',
      query,
      call({ body: '{"query": "l\'Alpine"}', workspace: 'f1db' }),
      'https://mi.app'
    )
    expect(text).toContain('curl -X POST "https://mi.app/query"')
    expect(text).toContain('-H "LIGHTRAG-WORKSPACE: f1db"')
    expect(text).toContain("-d '{\"query\":\"l'\\''Alpine\"}'")
  })

  test('Python usa sus propias palabras para true, false y null', () => {
    expect(snippet('python', query, call({ body }), 'https://mi.app')).toContain(
      'json={"query": "¿Quién ganó en Mónaco?", "stream": False, "top_k": None},'
    )
    expect(python([true, { a: null }])).toBe('[True, {"a": None}]')
  })

  test('n8n separa la clave, las cabeceras y el cuerpo', () => {
    const text = snippet('n8n', query, call({ body, workspace: 'f1db' }), 'https://mi.app')
    expect(text).toContain('Authentication: Header Auth\n  Name: X-API-Key\n  Value: <tu-clave>')
    expect(text).toContain('Send Headers\n  LIGHTRAG-WORKSPACE = f1db')
    expect(text).toContain('Send Body: JSON\n{')
  })

  test('las rutas de administración piden una sesión y las públicas nada', () => {
    const session = { ...query, access: 'session' } as Op
    const open = { ...query, access: 'public' } as Op
    expect(snippet('curl', session, call({ body }), '')).toContain(
      '-H "Authorization: Bearer <token>"'
    )
    expect(snippet('curl', open, call({ body }), '')).not.toMatch(/X-API-Key|Authorization/)
  })

  test('el JSON deja en una línea lo que cabe', () => {
    expect(pretty({ a: 1, b: [1, 2] })).toBe('{"a": 1, "b": [1, 2]}')
    expect(pretty({ corto: 1, largo: 'x'.repeat(30) }, 30)).toBe(
      `{\n  "corto": 1,\n  "largo": "${'x'.repeat(30)}"\n}`
    )
    expect(pretty({ a: undefined, b: {} })).toBe('{"b": {}}')
  })
})
