import { ChevronDown, ChevronLeft, Copy, Play } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Button, Card, FieldName } from '@/components/ui'
import { copyText } from '@/lib/clipboard'
import { apiUrl } from '@/lib/config'
import { useApp } from '@/lib/store'
import { STATUS, useCall } from './call'
import { type Access, type Input, type Op, usesWorkspace } from './openapi'
import { pretty } from './snippets'
import { CodePanel, TryPanel } from './Try'

const VISIBLE_FIELDS = 12
const ACCESS: Record<Access, string> = {
  public: 'Sin credenciales',
  session: 'Solo con sesión, no con clave',
  read: 'Requiere clave',
  write: 'Requiere clave con escritura'
}

/** Texto con partes en **negrita**. */
const rich = (text: string): ReactNode =>
  text.split(/\*\*([^*]+)\*\*/g).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part))

/** Descripción de LightRAG tal y como la trae su código: Markdown con bloques de código. */
function Original({ text }: { text: string }) {
  return (
    <details className="card p16 original">
      <summary>
        <h2 className="h2">Texto original de LightRAG</h2>
        <span className="small muted">En inglés, tal y como viene en su código.</span>
        <ChevronDown size={16} />
      </summary>
      {text
        .trim()
        .split(/```(?:\w+)?\n?/)
        .map((part, i) =>
          i % 2 ? (
            <pre key={i} className="code">
              {part.trim()}
            </pre>
          ) : (
            <p key={i}>{rich(part.trim())}</p>
          )
        )}
    </details>
  )
}

type Row = [string, ...ReactNode[]]
function Table({
  title,
  head,
  widths,
  rows
}: {
  title: string
  head: string[]
  widths: string[]
  rows: Row[]
}) {
  return (
    <div className="tbl-wrap">
      <table className="tbl params" aria-label={title}>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={h} scope="col" style={{ width: widths[i] }}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, ...cells]) => (
            <tr key={name}>
              <th scope="row" className="mono">
                <FieldName>{name}</FieldName>
              </th>
              {cells.map((c, j) => (
                <td key={j} data-label={head[j + 1]}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const headerRows = (op: Op): Row[] => [
  ...(op.access === 'session'
    ? [
        [
          'Authorization',
          'string',
          'Sí',
          'Bearer y el token que da POST /login. Aquí no sirven las claves de API.'
        ] as Row
      ]
    : ([
        [
          'X-API-Key',
          'string',
          'Sí',
          op.access === 'write'
            ? 'Clave de API de lectura y escritura.'
            : 'Clave de API. Vale una de solo lectura.'
        ],
        [
          'Authorization',
          'string',
          'Alternativa',
          'Bearer y la clave, o Bearer y el token de sesión.'
        ]
      ] as Row[])),
  ...(usesWorkspace(op.path)
    ? [
        [
          'LIGHTRAG-WORKSPACE',
          'string',
          'No',
          'Workspace. Sin ella, el de la clave o el predeterminado.'
        ] as Row
      ]
    : [])
]
const paramRows = (inputs: Input[]) =>
  inputs.map((p): Row => [
    p.name,
    p.type,
    p.required ? 'Sí' : p.fallback && p.fallback !== 'null' ? `No · ${p.fallback}` : 'No',
    p.text
  ])

function Params({ op }: { op: Op }) {
  const none = !op.route.length && !op.query.length
  const head = ['Nombre', 'Tipo', 'Requerido', 'Descripción']
  const widths = ['24%', '17%', '14%', '45%']
  const blocks: [string, Row[]][] = [
    ['Cabeceras de la petición', op.access === 'public' ? [] : headerRows(op)],
    ['Parámetros de ruta', paramRows(op.route)],
    ['Parámetros de consulta', paramRows(op.query)]
  ]
  return (
    <Card
      title="Parámetros"
      p16
      desc={
        op.access === 'public' && none
          ? 'Esta operación no necesita cabeceras ni parámetros.'
          : none
            ? 'Esta operación no tiene parámetros de ruta ni de consulta.'
            : undefined
      }
    >
      {blocks
        .filter(([, rows]) => rows.length)
        .map(([title, rows]) => (
          <section key={title} aria-label={title}>
            <h3 className="cap">{title}</h3>
            <Table title={title} head={head} widths={widths} rows={rows} />
          </section>
        ))}
    </Card>
  )
}

function RequestBody({ op }: { op: Op }) {
  const [all, setAll] = useState(false)
  const { type, fields } = op.body!
  const required = fields.filter((f) => f.required).map((f) => `«${f.name}»`)
  const count = fields.length === 1 ? '1 campo' : `${fields.length} campos`
  const need = !required.length
    ? 'ninguno obligatorio'
    : required.length === fields.length
      ? fields.length === 1
        ? 'obligatorio'
        : 'todos obligatorios'
      : required.length === 1
        ? `solo ${required[0]} es obligatorio`
        : `son obligatorios ${required.slice(0, -1).join(', ')} y ${required.at(-1)}`
  const hidden = fields.length - VISIBLE_FIELDS
  return (
    <Card
      title="Cuerpo de la petición"
      p16
      desc={
        <>
          {count}; {need}.
          {op.path.startsWith('/query') &&
            ' Lo que no se envía sale de los ajustes de consulta del workspace.'}
        </>
      }
    >
      <div className="inline small">
        <span className="muted">Tipo de contenido</span>
        <code className="mono">{type}</code>
      </div>
      <Table
        title="Campos del cuerpo"
        head={['Campo', 'Tipo', 'Por defecto', 'Descripción']}
        widths={['23%', '20%', '12%', '45%']}
        rows={(all ? fields : fields.slice(0, VISIBLE_FIELDS)).map((f) => [
          f.name,
          f.type,
          <span key="d" className="mono">
            {f.fallback ?? '—'}
          </span>,
          f.text
        ])}
      />
      {hidden > 0 && (
        <button
          type="button"
          className="btn out sm"
          style={{ alignSelf: 'flex-start' }}
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          <ChevronDown size={16} style={all ? { transform: 'rotate(180deg)' } : undefined} />
          {all ? 'Mostrar menos' : `Mostrar ${hidden} ${hidden === 1 ? 'campo' : 'campos'} más`}
        </button>
      )}
    </Card>
  )
}

function Reply({
  code,
  title,
  note,
  fields,
  sample
}: {
  code: number
  title?: string
  note?: string
  fields?: [string, string][]
  sample?: unknown
}) {
  return (
    <section className="reply" aria-label={`Respuesta ${code}`}>
      <header>
        <span className={`code-badge ${code === 200 ? 'ok' : ''}`}>{code}</span>
        <b>{title || STATUS[code]}</b>
        {note && <span className="small muted">{note}</span>}
      </header>
      {fields && fields.length > 0 && (
        <p className="small muted">
          {fields.map(([name, type], i) => (
            <span key={name}>
              {i > 0 && ' · '}
              <b>{name}</b> ({type})
            </span>
          ))}
        </p>
      )}
      {sample !== undefined && (
        <pre className="code">{typeof sample === 'string' ? sample : pretty(sample, 88)}</pre>
      )}
    </section>
  )
}

function Replies({ op }: { op: Op }) {
  const ws = useApp((s) => s.workspace) || 'default'
  const { reply } = op
  const data = usesWorkspace(op.path)
  const inputs: [string, Input][] = [
    ...op.route.map((p) => ['path', p] as [string, Input]),
    ...op.query.map((p) => ['query', p] as [string, Input]),
    ...(op.body?.fields || []).map((p) => ['body', p] as [string, Input])
  ]
  const [where, first] =
    inputs.find(([w, p]) => w !== 'path' && p.required) ||
    inputs.find(([, p]) => /integer|number/.test(p.type)) ||
    []
  const forbidden =
    op.access === 'session'
      ? 'Esta operación necesita una sesión de la interfaz, no una clave de API.'
      : op.access === 'write'
        ? 'La clave es de solo lectura.'
        : `La clave solo da acceso al workspace «${ws}».`
  return (
    <Card title="Respuestas" p16>
      <Reply
        code={200}
        title="Respuesta correcta"
        note={[reply.type, reply.model].filter(Boolean).join(' · ')}
        fields={reply.fields}
        sample={reply.sample}
      />
      {op.access !== 'public' && (
        <Reply
          code={401}
          note="Faltan las credenciales o no valen"
          sample={{
            detail:
              op.access === 'session'
                ? 'No credentials provided. Please login.'
                : 'Clave de API no válida.'
          }}
        />
      )}
      {(op.access === 'session' ||
        op.access === 'write' ||
        data ||
        op.route.some((p) => p.name === 'ws')) &&
        op.access !== 'public' && (
          <Reply
            code={403}
            note={
              op.access === 'session'
                ? 'Se ha llamado con una clave'
                : op.access === 'write'
                  ? 'La clave no puede escribir o es de otro workspace'
                  : 'La clave es de otro workspace'
            }
            sample={{ detail: forbidden }}
          />
        )}
      {op.route.some((p) => p.name !== 'ws') && op.isNew && (
        <Reply code={404} note="No hay nada con ese identificador" />
      )}
      {op.conflict && (
        <Reply code={409} note={op.conflict[0]} sample={{ detail: op.conflict[1] }} />
      )}
      {first && (
        <Reply
          code={422}
          note={
            where === 'body'
              ? 'El cuerpo no cumple el esquema'
              : 'Un parámetro no cumple el esquema'
          }
          sample={{
            detail: [
              first.required
                ? { type: 'missing', loc: [where, first.name], msg: 'Field required' }
                : {
                    type: 'int_parsing',
                    loc: [where, first.name],
                    msg: 'Input should be a valid integer, unable to parse string as an integer'
                  }
            ]
          }}
        />
      )}
      {data && op.access !== 'public' && (
        <Reply
          code={503}
          note="El workspace se está re-embebiendo o le falta configuración"
          sample={{
            detail: `El workspace «${ws}» se está re-embebiendo; vuelve a estar disponible al terminar.`,
            rebuilding: true,
            workspace: ws
          }}
        />
      )}
    </Card>
  )
}

export function Detail({ op }: { op: Op }) {
  const navigate = useNavigate()
  const fromList = Boolean(useLocation().state?.fromList)
  const state = useCall(op)
  const base = apiUrl()
  return (
    <div className="gr-body">
      <main className="gr-main">
        <nav aria-label="Ruta de navegación" className="crumbs">
          <Link to="/api">API</Link>
          <span aria-hidden="true">/</span>
          <span>{op.group}</span>
          <span aria-hidden="true">/</span>
          <b aria-current="page">
            {op.method} {op.path}
          </b>
        </nav>
        <div className="title-row endpoint-title">
          <div className="t">
            <h1>
              <span className={`method ${op.method}`}>{op.method}</span>
              <code>{op.path}</code>
            </h1>
            <p className="sub">{rich(op.about || op.summary)}</p>
          </div>
          <div className="inline">
            <Button
              kind="pri"
              className="narrow-only"
              icon={<Play size={16} />}
              onClick={() =>
                document.getElementById('probar')?.scrollIntoView({ behavior: 'smooth' })
              }
            >
              Probar
            </Button>
            <Button
              kind="out"
              icon={<Copy size={16} />}
              onClick={() => copyText(`${base}${op.path}`, 'URL copiada')}
            >
              Copiar URL
            </Button>
            <Button
              kind="ghost"
              className="at-end"
              icon={<ChevronLeft size={16} />}
              onClick={() => (fromList ? navigate(-1) : navigate('/api'))}
            >
              Volver a la API
            </Button>
          </div>
        </div>
        <div className="inline">
          <span className="badge">
            {op.isNew ? 'Nuevo en este proyecto' : 'Compatible con LightRAG'}
          </span>
          <span className="badge">{ACCESS[op.access]}</span>
        </div>
        <Params op={op} />
        {op.body && op.body.fields.length > 0 && <RequestBody op={op} />}
        {op.body?.sample !== undefined && (
          <Card title="Ejemplo de cuerpo" p16>
            <pre className="code">{pretty(op.body.full ?? op.body.sample, 88)}</pre>
          </Card>
        )}
        <Replies op={op} />
        {op.original && <Original text={op.original} />}
      </main>
      <aside id="probar" className="gr-aside endpoint-aside" aria-label="Probar y código">
        <TryPanel op={op} {...state} />
        <CodePanel op={op} call={state.call} base={base} />
      </aside>
    </div>
  )
}
