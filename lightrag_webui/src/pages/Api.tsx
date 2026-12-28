import { ChevronLeft, ChevronRight, Copy, ExternalLink, Search } from 'lucide-react'
import { useLayoutEffect } from 'react'
import { Link, useNavigationType, useSearchParams } from 'react-router-dom'
import {
  Button,
  Callout,
  Card,
  Empty,
  Field,
  Loading,
  Segmented,
  SelectInput,
  TitleRow
} from '@/components/ui'
import { Detail } from '@/features/endpoints/Detail'
import { ImportCard } from '@/features/endpoints/Import'
import { KeysCard } from '@/features/endpoints/Keys'
import { type Op, type OpGroup, useSpec } from '@/features/endpoints/openapi'
import { copyText } from '@/lib/clipboard'
import { apiUrl, apiPrefix } from '@/lib/config'
import { useApp } from '@/lib/store'

export default function ApiPage() {
  const [params] = useSearchParams()
  const arriving = useNavigationType() !== 'POP'
  const { groups, loading, error } = useSpec()
  const id = params.get('m') && params.get('p') ? `${params.get('m')} ${params.get('p')}` : null
  // Un detalle se abre siempre por arriba; al volver, el navegador deja la lista donde estaba.
  useLayoutEffect(() => {
    if (id && arriving) window.scrollTo(0, 0)
  }, [id, arriving])
  if (!id) return <Home groups={groups} loading={loading} error={error} />
  const op = groups.flatMap((g) => g.ops).find((o) => o.id === id && !o.external)
  if (op) return <Detail key={op.id} op={op} />
  return (
    <main className="gr-main">
      {loading ? (
        <Loading />
      ) : (
        <>
          <Callout
            kind="err"
            title={error ? 'No se pudo leer la especificación OpenAPI' : 'No existe ese endpoint'}
          >
            {error || id}
          </Callout>
          <div>
            <Link to="/api" className="btn out">
              <ChevronLeft size={16} />
              Volver a la API
            </Link>
          </div>
        </>
      )}
    </main>
  )
}

function AccessCard({ base }: { base: string }) {
  const ws = useApp((s) => s.workspace) || 'default'
  const rows = [
    ['URL base', base],
    ['Cabecera de clave', 'X-API-Key: <tu-clave>'],
    ['Alternativa', 'Authorization: Bearer <tu-clave>'],
    ['Workspace (opcional)', `LIGHTRAG-WORKSPACE: ${ws}`]
  ]
  return (
    <Card title="Acceso" desc="Una URL y una clave bastan. Sin acceso a Postgres ni a la interfaz.">
      <dl className="copy-rows">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <span className="mono">{value}</span>
            </dd>
            <Button
              size="sm"
              icon={<Copy size={15} />}
              aria-label={`Copiar: ${label}`}
              onClick={() => copyText(value)}
            />
          </div>
        ))}
      </dl>
      <p className="small muted" style={{ margin: 0 }}>
        Una clave ligada a un workspace solo entra en ese: si no envías la cabecera, se usa el suyo.
        Tus flujos de n8n solo cambian la URL y la clave.
      </p>
    </Card>
  )
}

function ExampleCard({ base }: { base: string }) {
  const ws = useApp((s) => s.workspace) || 'default'
  return (
    <Card title="Ejemplo para n8n" p16>
      <pre className="code">{`POST ${base}/graph/import
X-API-Key: <tu-clave>
LIGHTRAG-WORKSPACE: ${ws}

{"entities": [{"entity_name": "Lewis Hamilton",
               "entity_type": "driver",
               "description": "Piloto de F1.",
               "source_id": "f1db"}],
 "relationships": [{"src_id": "Lewis Hamilton",
                    "tgt_id": "Mercedes",
                    "description": "Pilotó para Mercedes.",
                    "keywords": "pilotó para",
                    "weight": 1.0,
                    "source_id": "f1db"}]}`}</pre>
      <p className="small muted" style={{ margin: 0 }}>
        Los flujos que ya usan /graph/entity/create y /graph/relation/create siguen valiendo. Con
        /graph/import mandas el lote entero en una sola llamada.
      </p>
    </Card>
  )
}

function Row({ op }: { op: Op }) {
  const inner = (
    <>
      <span className={`method ${op.method}`}>{op.method}</span>
      <span className="grow">
        <code>{op.path}</code>
        <span className="small muted">{op.summary}</span>
      </span>
      {op.external ? (
        <ExternalLink size={16} className="muted" />
      ) : (
        <ChevronRight size={16} className="muted" />
      )}
    </>
  )
  if (op.external)
    return (
      <a href={`${apiPrefix}${op.path}`} target="_blank" rel="noreferrer">
        {inner}
      </a>
    )
  return (
    <Link to={`/api?m=${op.method}&p=${encodeURIComponent(op.path)}`} state={{ fromList: true }}>
      {inner}
    </Link>
  )
}

type Origin = 'all' | 'compat' | 'new'
const BLOCKS = [
  {
    isNew: false,
    title: 'Compatibles con LightRAG',
    text: 'Mismas rutas y cuerpos que LightRAG, con la emulación de Ollama en /api.'
  },
  {
    isNew: true,
    title: 'Nuevos en este proyecto',
    text: 'Workspaces, ajustes, conexiones, claves, importación, comunidades y búsqueda.'
  }
]
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

function Endpoints({
  groups,
  loading,
  error
}: {
  groups: OpGroup[]
  loading: boolean
  error: string | null
}) {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') || ''
  const method = params.get('metodo') || 'Todos'
  const origin = (params.get('origen') || 'all') as Origin
  const set = (name: string, value: string) =>
    setParams(
      (p) => {
        if (value) p.set(name, value)
        else p.delete(name)
        return p
      },
      { replace: true }
    )
  const matches = (o: Op) =>
    (method === 'Todos' || o.method === method) &&
    plain(`${o.path} ${o.summary} ${o.group}`).includes(plain(q.trim()))
  const visible = groups
    .map((g) => ({ ...g, ops: g.ops.filter(matches) }))
    .filter((g) => g.ops.length && (origin === 'all' || (origin === 'new') === g.isNew))
  const count = (list: OpGroup[], isNew?: boolean) =>
    list
      .filter((g) => isNew === undefined || g.isNew === isNew)
      .reduce((n, g) => n + g.ops.length, 0)
  return (
    <Card
      title="Endpoints"
      desc="Cada endpoint abre su detalle: descripción, parámetros, cuerpo, respuestas, prueba y código."
    >
      <div className="endpoint-filters">
        <Field id="a-q" label="Filtrar endpoints">
          <div className="with-icon">
            <Search size={16} />
            <input
              id="a-q"
              type="search"
              className="input"
              placeholder="Ruta o descripción"
              value={q}
              onChange={(e) => set('q', e.target.value)}
            />
          </div>
        </Field>
        <SelectInput
          label="Método"
          value={method}
          onChange={(v) => set('metodo', v === 'Todos' ? '' : v)}
          options={['Todos', 'GET', 'POST', 'PUT', 'DELETE']}
        />
        <Segmented<Origin>
          label="Origen del endpoint"
          value={origin}
          onChange={(v) => set('origen', v === 'all' ? '' : v)}
          items={[
            { value: 'all', label: 'Todos', n: count(groups) },
            { value: 'compat', label: 'Compatibles', n: count(groups, false) },
            { value: 'new', label: 'Nuevos', n: count(groups, true) }
          ]}
        />
      </div>
      {loading && <Loading />}
      {error && (
        <Callout kind="err" title="No se pudo leer la especificación OpenAPI">
          {error}
        </Callout>
      )}
      {!loading && !error && !visible.length && (
        <Empty
          title="Ningún endpoint coincide"
          desc="Prueba con otra palabra u otro método."
          action={
            <Button kind="out" onClick={() => setParams({}, { replace: true })}>
              Quitar los filtros
            </Button>
          }
        />
      )}
      {BLOCKS.filter((b) => count(visible, b.isNew)).map((b) => (
        <section key={b.title} aria-label={b.title} className="endpoint-block">
          <h3>
            {b.title} · {count(visible, b.isNew)}
          </h3>
          <p className="small muted">{b.text}</p>
          <div className="endpoint-cols">
            {[0, 1]
              .map((column) => visible.filter((g) => g.isNew === b.isNew && g.column === column))
              .filter((list) => list.length)
              .map((list) => (
                <div key={list[0].title}>
                  {list.map((g) => (
                    <section key={g.title} aria-label={g.title}>
                      <h4 className="cap">
                        {g.title} <span>({g.ops.length})</span>
                      </h4>
                      <ul className="endpoints">
                        {g.ops.map((o) => (
                          <li key={o.id}>
                            <Row op={o} />
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
              ))}
          </div>
        </section>
      ))}
    </Card>
  )
}

function Home({
  groups,
  loading,
  error
}: {
  groups: OpGroup[]
  loading: boolean
  error: string | null
}) {
  const base = apiUrl()
  const total = (isNew: boolean) =>
    groups.filter((g) => g.isNew === isNew).reduce((n, g) => n + g.ops.length, 0)
  const [compatible, own] = [total(false), total(true)]
  return (
    <div className="gr-body">
      <main className="gr-main">
        <TitleRow
          title="API"
          sub={`Todo lo que hace la interfaz se puede hacer por HTTP.${groups.length ? ` ${compatible + own} endpoints: ${compatible} compatibles con LightRAG y ${own} nuevos.` : ''}`}
        />
        <div className="cols api-cols">
          <div className="stack g20">
            <AccessCard base={base} />
            <KeysCard />
          </div>
          <div className="stack g20">
            <ImportCard />
            <ExampleCard base={base} />
          </div>
        </div>
        <Endpoints groups={groups} loading={loading} error={error} />
      </main>
    </div>
  )
}
