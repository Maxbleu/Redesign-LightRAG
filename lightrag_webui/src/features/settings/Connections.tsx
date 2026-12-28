import {
  Cpu,
  Database,
  Eye,
  KeyRound,
  Layers,
  MessageCircle,
  Plus,
  RotateCw,
  User
} from 'lucide-react'
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Callout, Menu, MenuItem, TitleRow } from '@/components/ui'
import { api } from '@/lib/api'
import { errText } from '@/lib/errors'
import { toast, useApp } from '@/lib/store'
import type { ApiKey, Connection, TestResult } from '@/lib/types'
import { AccountsPanel } from './connections/AccountsPanel'
import { ConnectionRow } from './connections/ConnectionRow'
import { LlmPanel } from './connections/LlmPanel'
import { PostgresPanel } from './connections/PostgresPanel'
import { RerankPanel } from './connections/RerankPanel'
import type { PageProps } from './form'

const CONN_ICON: Record<string, ReactNode> = {
  postgres: <Database size={18} />,
  llm: <MessageCircle size={18} />,
  keyword: <MessageCircle size={18} />,
  query: <MessageCircle size={18} />,
  vlm: <Eye size={18} />,
  embedding: <Cpu size={18} />,
  rerank: <Layers size={18} />,
  accounts: <User size={18} />,
  apikeys: <KeyRound size={18} />
}
export function ConnectionsPage({ scopeKey, scope, setup, ws }: PageProps) {
  const navigate = useNavigate()
  const epoch = useApp((s) => s.epoch)
  const [list, setList] = useState<Connection[]>([])
  const [keys, setKeys] = useState<ApiKey[] | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  const [testing, setTesting] = useState<Record<string, boolean>>({})
  const stops = useRef<Record<string, () => void>>({})
  const asideRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (sel && window.innerWidth < 1000)
      asideRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [sel])
  const load = useCallback(() => {
    api
      .connections(ws)
      .then((r) => setList(r.connections))
      .catch((e) =>
        toast({ kind: 'err', title: 'No se pudieron cargar las conexiones', text: errText(e) })
      )
    api
      .apiKeys()
      .then((r) => setKeys(r.keys))
      .catch(() => setKeys(null))
  }, [ws])
  useEffect(() => {
    load()
  }, [load, epoch])
  /** Una prueba que se cancela no da resultado: null. */
  const probe = async (id: string): Promise<TestResult | null> => {
    const control = new AbortController()
    stops.current[id] = () => control.abort()
    setTesting((t) => ({ ...t, [id]: true }))
    try {
      return await api.testConnection(id, ws, {}, control.signal)
    } catch (e) {
      return control.signal.aborted ? null : { ok: false, error: errText(e) }
    } finally {
      setTesting((t) => ({ ...t, [id]: false }))
    }
  }
  const test = async (id: string) => {
    const title = list.find((c) => c.id === id)?.title || id
    const r = await probe(id)
    if (!r) return
    toast(
      r.ok
        ? { kind: 'ok', title: `${title}: conectado`, text: r.detail }
        : { kind: 'err', title: `${title}: la prueba falló`, text: r.error }
    )
    load()
  }
  const testAll = async () => {
    const asked = list.filter((c) => c.state !== 'none' && c.state !== 'inherit')
    const results = await Promise.all(asked.map((c) => probe(c.id)))
    const used = asked.filter((_, i) => results[i])
    const wrong = asked.filter((_, i) => results[i] && !results[i].ok).map((c) => c.title)
    if (used.length)
      toast(
        wrong.length
          ? {
              kind: 'err',
              title: `${wrong.length} de ${used.length} conexiones fallan`,
              text: wrong.join(', ')
            }
          : { kind: 'ok', title: `Las ${used.length} conexiones responden` }
      )
    load()
  }
  const byId: Record<string, Connection> = Object.fromEntries(list.map((c) => [c.id, c]))
  const extra: Connection[] = [
    {
      id: 'accounts',
      title: 'Cuentas de la interfaz',
      state: setup?.auth.accounts ? 'ok' : 'none',
      summary: setup?.auth.accounts
        ? 'Acceso con usuario y contraseña (AUTH_ACCOUNTS)'
        : 'Sin cuentas: la interfaz entra como invitado'
    },
    {
      id: 'apikeys',
      title: 'Claves de API',
      state: keys && keys.length ? 'ok' : 'none',
      summary: keys
        ? `${keys.length} ${keys.length === 1 ? 'clave' : 'claves'} · X-API-Key y Bearer${setup?.auth.api_key ? ' · más la clave maestra LIGHTRAG_API_KEY' : ''}`
        : 'Sin datos'
    }
  ]
  const groups = [
    {
      title: 'Base de datos',
      desc: 'Único servicio: grafo, vectores, documentos, ajustes y claves.',
      list: [byId.postgres].filter(Boolean)
    },
    {
      title: 'Modelos de lenguaje',
      desc: 'Un modelo principal y, si lo necesitas, uno distinto por rol.',
      list: [byId.llm, byId.keyword, byId.query, byId.vlm].filter(Boolean)
    },
    {
      title: 'Recuperación',
      desc: 'Vectores y reordenación de resultados.',
      list: [byId.embedding, byId.rerank].filter(Boolean)
    },
    { title: 'Acceso', desc: 'Quién puede entrar a la interfaz y a la API.', list: extra }
  ]
  const open = (id: string) => {
    if (id === 'embedding') navigate('/ajustes/embeddings')
    else if (id === 'apikeys') navigate('/api')
    else setSel(id)
  }
  const selConn = sel ? byId[sel] || extra.find((c) => c.id === sel) : null
  const unconfigured = list.filter((c) => c.state === 'none' || c.state === 'inherit')
  return (
    <>
      <main className="gr-main" style={{ flexBasis: 480 }}>
        <TitleRow
          title="Conexiones"
          sub="Todo lo que el servicio necesita para funcionar. Cada conexión se puede probar antes de guardarla y sus claves se cifran en Postgres."
          actions={
            <>
              <Button
                kind="out"
                icon={<RotateCw size={16} />}
                onClick={testAll}
                busy={Object.values(testing).some(Boolean)}
              >
                Probar todas
              </Button>
              <Menu
                button={(props) => (
                  <Button kind="pri" icon={<Plus size={16} />} {...props}>
                    Añadir conexión
                  </Button>
                )}
              >
                {unconfigured.length === 0 && (
                  <div className="small muted" style={{ padding: 10 }}>
                    Todas las conexiones están configuradas.
                  </div>
                )}
                {unconfigured.map((c) => (
                  <MenuItem key={c.id} icon={CONN_ICON[c.id]} onClick={() => open(c.id)}>
                    {c.title}
                  </MenuItem>
                ))}
              </Menu>
            </>
          }
        />
        {scopeKey !== '_global' && (
          <Callout title={`Los cambios se guardan solo para ${ws}`}>
            El resto de workspaces sigue con los ajustes comunes. Cambia el ámbito en la parte de
            abajo del panel de edición.
          </Callout>
        )}
        {groups.map((g) => (
          <section key={g.title} aria-label={g.title} className="stack g8">
            <div>
              <h2 className="h2">{g.title}</h2>
              <p className="small muted" style={{ margin: '2px 0 0' }}>
                {g.desc}
              </p>
            </div>
            <ul className="conn-list">
              {g.list.map((conn) => (
                <ConnectionRow
                  key={conn.id}
                  conn={conn}
                  icon={CONN_ICON[conn.id]}
                  selected={sel === conn.id}
                  testing={!!testing[conn.id]}
                  onOpen={() => open(conn.id)}
                  onTest={() => test(conn.id)}
                  onStop={() => stops.current[conn.id]?.()}
                />
              ))}
            </ul>
          </section>
        ))}
      </main>
      <aside ref={asideRef} className="gr-aside wide" aria-label="Detalle de la conexión">
        {!selConn ? (
          <div className="stack">
            <p className="cap">Detalle de la conexión</p>
            <p className="small muted" style={{ margin: 0 }}>
              Elige «Editar» en una conexión para cambiar el proveedor, el modelo o la clave. Puedes
              probarla antes de guardar.
            </p>
            <Callout title="Las claves no se muestran">
              Se guardan cifradas en Postgres con APP_SECRET. Para cambiar una, escribe la nueva.
            </Callout>
            {setup && !setup.app_secret && (
              <Callout kind="err" title="Falta APP_SECRET">
                Sin esa variable del servicio no se pueden guardar claves de API.
              </Callout>
            )}
          </div>
        ) : selConn.id === 'postgres' ? (
          <PostgresPanel
            setup={setup}
            conn={selConn}
            onClose={() => setSel(null)}
            onTest={() => test('postgres')}
            testing={!!testing.postgres}
          />
        ) : selConn.id === 'accounts' ? (
          <AccountsPanel setup={setup} onClose={() => setSel(null)} />
        ) : selConn.id === 'rerank' ? (
          <RerankPanel
            key={`rr-${scopeKey}`}
            scopeKey={scopeKey}
            scope={scope}
            ws={ws}
            conn={selConn}
            onClose={() => setSel(null)}
            onChange={load}
          />
        ) : (
          <LlmPanel
            key={`${selConn.id}-${scopeKey}`}
            role={selConn.id}
            scopeKey={scopeKey}
            scope={scope}
            ws={ws}
            conn={selConn}
            onClose={() => setSel(null)}
            onChange={load}
          />
        )}
      </aside>
    </>
  )
}
