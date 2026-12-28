import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronLeft,
  CircleDashed,
  Download,
  Plus,
  RotateCw,
  Upload
} from 'lucide-react'
import { type ReactNode, useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Action,
  Button,
  Callout,
  Card,
  FieldName,
  KeyValues,
  Loading,
  TitleRow
} from '@/components/ui'
import { EnvImport } from '@/features/settings/EnvImport'
import { SettingText, TestView } from '@/features/settings/form'
import { AWS_KEYS, llmKeys } from '@/features/settings/keys'
import { AwsFields, EmbeddingFields, ModelFields } from '@/features/settings/ModelFields'
import { NewWorkspaceDialog } from '@/features/settings/NewWorkspace'
import { type Form, useSettingsForm } from '@/features/settings/useSettingsForm'
import { useTest } from '@/features/settings/useTest'
import { api } from '@/lib/api'
import { errText } from '@/lib/errors'
import { plural } from '@/lib/format'
import { skipSetup } from '@/lib/setup'
import { toast, useApp } from '@/lib/store'
import type { SetupStatus, TestResult, Workspace } from '@/lib/types'

const STEPS = [
  { title: 'Base de datos', text: 'PostgreSQL, único servicio' },
  { title: 'Modelos de lenguaje', text: 'Extracción y consulta' },
  { title: 'Embeddings', text: 'Modelo y dimensión' },
  { title: 'Workspace', text: 'Nombre y descripción' },
  { title: 'Primer documento', text: 'Opcional' }
]
const LLM_KEYS = [...llmKeys(''), ...AWS_KEYS]
const EMBEDDING_KEYS = [
  'EMBEDDING_BINDING',
  'EMBEDDING_BINDING_HOST',
  'EMBEDDING_BINDING_API_KEY',
  'EMBEDDING_MODEL',
  'EMBEDDING_DIM',
  ...AWS_KEYS
]

type StepProps = {
  setup: SetupStatus | null
  refresh: () => Promise<SetupStatus | null>
  back?: () => void
  next: () => void
}

export default function SetupPage({ status }: { status: SetupStatus | null }) {
  const [setup, setSetup] = useState(status)
  const [step, setStep] = useState(0)
  const [reached, setReached] = useState(0)
  // Los formularios viven aquí para no perder lo escrito al volver un paso atrás.
  const llm = useSettingsForm('_global')
  const embedding = useSettingsForm('_global')
  const refresh = useCallback(async () => {
    try {
      const now = await api.setup()
      setSetup(now)
      return now
    } catch {
      return null /* se queda lo que ya se sabía */
    }
  }, [])
  useEffect(() => {
    api
      .setup()
      .then(setSetup)
      .catch(() => undefined)
  }, [])
  useEffect(skipSetup, [])
  const go = (to: number) => {
    setStep(to)
    setReached((r) => Math.max(r, to))
    window.scrollTo(0, 0)
  }
  const props: StepProps = {
    setup,
    refresh,
    back: step ? () => go(step - 1) : undefined,
    next: () => go(step + 1)
  }
  return (
    <div className="gr-body">
      <nav aria-label="Pasos de la configuración inicial" className="gr-subnav wizard">
        <ol>
          {STEPS.map((s, i) => (
            <li key={s.title} aria-current={i === step ? 'step' : undefined}>
              <button
                type="button"
                disabled={i > reached}
                onClick={() => go(i)}
                aria-label={`Paso ${i + 1}: ${s.title}`}
              >
                <span className={`n ${i < step ? 'done' : ''}`}>
                  {i < step ? <Check size={15} /> : i + 1}
                </span>
                <span className="txt">
                  <b>{s.title}</b>
                  {s.text}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <main className="gr-main">
        <TitleRow
          title="Configura GraphRAG"
          sub={`Paso ${step + 1} de 5 · ${STEPS[step].title}. Todo el estado vive en PostgreSQL: grafo, vectores, documentos, ajustes y claves.`}
        />
        {step === 0 && <DatabaseStep {...props} />}
        {step === 1 && <LlmStep {...props} form={llm} />}
        {step === 2 && <EmbeddingStep {...props} form={embedding} />}
        {step === 3 && <WorkspaceStep {...props} />}
        {step === 4 && <DocumentStep {...props} />}
      </main>
      <aside className="gr-aside" aria-label="Ayuda del paso">
        <Card title="Qué se guarda y dónde" p16>
          <KeyValues
            rows={[
              [
                'Tablas',
                <span className="mono small" key="t">
                  lightrag_* · graphrag_*
                </span>
              ],
              ['Workspace inicial', setup?.default_workspace || 'Paso 4'],
              ['Backend de vectores', 'pgvector'],
              ['Ajustes', 'En Postgres'],
              ['Claves', 'En Postgres, cifradas']
            ]}
          />
        </Card>
        <Card title="Variables del servicio" p16>
          <pre className="code">
            {[
              ['DATABASE_URL', '${{pgvector.DATABASE_URL}}'],
              ['APP_SECRET', '<cadena aleatoria>'],
              ['AUTH_ACCOUNTS', 'admin:<contraseña>'],
              ['TOKEN_SECRET', '<cadena aleatoria>']
            ].map(([k, v]) => (
              <div key={k}>
                <FieldName>{k}</FieldName>=<wbr />
                {v}
              </div>
            ))}
          </pre>
          <p className="small muted" style={{ margin: 0 }}>
            Con las dos primeras el asistente arranca; las otras dos protegen el acceso. El resto se
            configura aquí y se guarda en Postgres, no en variables.
          </p>
        </Card>
        <EnvImport
          onDone={() => {
            refresh()
            useApp.getState().bump()
          }}
        />
      </aside>
    </div>
  )
}

function Footer({ back, children }: { back?: () => void; children: ReactNode }) {
  return (
    <div className="wizard-foot">
      <Button
        kind="ghost"
        className="at-start"
        icon={<ChevronLeft size={16} />}
        disabled={!back}
        onClick={back}
      >
        Atrás
      </Button>
      {children}
    </div>
  )
}

/** Una comprobación: hecha, con un problema o todavía sin poder saberse. */
function Line({ ok, pending, children }: { ok?: boolean; pending?: boolean; children: ReactNode }) {
  return (
    <li className={pending ? 'muted' : undefined}>
      {pending ? (
        <CircleDashed size={16} />
      ) : ok ? (
        <Check size={16} />
      ) : (
        <AlertTriangle size={16} className="danger" />
      )}
      <span>{children}</span>
    </li>
  )
}

function DatabaseStep({ setup, refresh, next }: StepProps) {
  const [testing, setTesting] = useState(false)
  const db = setup?.database
  const on = !!db?.connected
  const test = async () => {
    setTesting(true)
    try {
      const r = await api.testConnection('postgres')
      await refresh()
      toast(
        r.ok
          ? { kind: 'ok', title: 'Postgres responde', text: r.detail }
          : { kind: 'err', title: 'Sin conexión con Postgres', text: r.error }
      )
    } catch (e) {
      toast({ kind: 'err', title: 'No se pudo probar', text: errText(e) })
    } finally {
      setTesting(false)
    }
  }
  return (
    <>
      <Card title="Conexión a PostgreSQL">
        <div className="card panel p16 database">
          <div className="inline between">
            <b>Variable DATABASE_URL del servicio</b>
            <span className={`badge ${db && !db.url ? 'danger' : ''}`}>
              {!db ? 'Comprobando…' : db.url ? 'Detectada' : 'Falta'}
            </span>
          </div>
          <p className="small muted">
            Railway la rellena al enlazar el servicio de Postgres con este. También valen las
            variables POSTGRES_* de LightRAG.
          </p>
          {db?.url && <code className="mono">{db.url}</code>}
        </div>
      </Card>
      <Card title="Comprobaciones">
        <ul className="checks">
          <Line ok={on} pending={!db}>
            {on
              ? `Conexión establecida · ${db.latency_ms} ms`
              : db
                ? `Sin conexión. ${db.error || 'Revisa DATABASE_URL en Railway.'}`
                : 'Conexión con PostgreSQL'}
          </Line>
          <Line ok={db?.can_create} pending={!on}>
            {on
              ? `PostgreSQL ${db.server_version} · ${db.can_create ? 'permiso para crear tablas' : 'el usuario no puede crear tablas'}`
              : 'Versión y permiso para crear tablas'}
          </Line>
          <Line ok={db?.pgvector_available} pending={!on}>
            {on && !db.pgvector_available ? (
              <>
                Falta la extensión <b>vector</b>: usa la plantilla de Postgres con pgvector de
                Railway
              </>
            ) : on ? (
              <>
                Extensión <b>vector</b> disponible ({db.pgvector_version}) · se usa con índice{' '}
                {setup?.service?.vector_index_type || 'HNSW'}
              </>
            ) : (
              <>
                Extensión <b>vector</b>
              </>
            )}
          </Line>
          <Line ok={setup?.app_secret} pending={!setup}>
            {setup && !setup.app_secret ? (
              <>
                Falta <b>APP_SECRET</b>: sin ella no se pueden guardar claves de API
              </>
            ) : (
              <>
                Variable <b>APP_SECRET</b> presente · cifra las claves guardadas
              </>
            )}
          </Line>
          <Line ok={setup?.auth.accounts} pending={!setup}>
            {setup && !setup.auth.accounts ? (
              <>
                Sin <b>AUTH_ACCOUNTS</b> entra cualquiera que tenga la URL. Añade{' '}
                <b>AUTH_ACCOUNTS</b> y <b>TOKEN_SECRET</b> en Railway
              </>
            ) : (
              <>
                Acceso con usuario y contraseña (<b>AUTH_ACCOUNTS</b>)
              </>
            )}
          </Line>
          <Line ok pending={!setup?.ready_workspaces.length}>
            {setup?.ready_workspaces.length ? (
              <>
                Tablas <b>lightrag_*</b> creadas
              </>
            ) : (
              <>
                Al configurar los embeddings se crean las tablas con prefijo <b>lightrag_</b>
              </>
            )}
          </Line>
        </ul>
      </Card>
      <Footer>
        <Button kind="out" icon={<RotateCw size={16} />} busy={testing} onClick={test}>
          Probar conexión
        </Button>
        <Button kind="pri" icon={<ArrowRight size={16} />} disabled={!on} onClick={next}>
          Continuar
        </Button>
      </Footer>
    </>
  )
}

/** Un modelo que se prueba con lo escrito, antes de guardarlo. */
function ModelStep({
  id,
  form,
  keys,
  secret,
  title,
  desc,
  ready,
  refresh,
  back,
  next,
  children,
  extra
}: StepProps & {
  id: string
  form: Form
  keys: string[]
  secret: string
  title: string
  desc: string
  ready: boolean
  children: (refused: boolean) => ReactNode
  extra?: (r: TestResult) => ReactNode
}) {
  const workspace = useApp((s) => s.workspace)
  const { result, testing, test, refused } = useTest(form, {
    id,
    ws: workspace || undefined,
    keys,
    secret
  })
  const save = async () => {
    const pending = form.changed.length > 0
    const saved = await form.save(keys)
    if (!saved) return
    const now = await refresh()
    // Mientras falte uno de los dos modelos es normal que el workspace no arranque.
    const complete =
      now?.connections.llm.state !== 'none' && now?.connections.embedding.state !== 'none'
    if (pending && saved.error && complete)
      toast({ kind: 'err', title: 'Guardado, pero el workspace no arranca', text: saved.error })
    if (pending) useApp.getState().bump()
    next()
  }
  return (
    <>
      <Card title={title} desc={desc}>
        {form.view ? (
          <div className="fields" style={{ ['--min' as any]: '240px' }}>
            {children(refused)}
          </div>
        ) : form.loadError ? (
          <Callout kind="err" title="No se pueden leer los ajustes">
            {form.loadError}
          </Callout>
        ) : (
          <Loading />
        )}
        <TestView r={result} />
        {result && extra?.(result)}
      </Card>
      <Footer back={back}>
        <Button
          kind="out"
          icon={<RotateCw size={16} />}
          busy={testing}
          disabled={!form.view}
          onClick={test}
        >
          Probar conexión
        </Button>
        <Button
          kind="pri"
          icon={<ArrowRight size={16} />}
          busy={form.saving}
          disabled={!ready}
          onClick={save}
        >
          {form.changed.length ? 'Guardar y continuar' : 'Continuar'}
        </Button>
      </Footer>
    </>
  )
}

/** Sin proveedor elegido, LightRAG supone Ollama en la misma máquina, que en Railway no existe: se propone OpenAI. */
function useProvider(form: Form, key: string) {
  const { view, set } = form
  const chosen = form.text(key)
  useEffect(() => {
    if (view && !chosen) set(key, 'openai')
  }, [view, chosen, set, key])
  return chosen || 'openai'
}

function LlmStep({ form, ...step }: StepProps & { form: Form }) {
  const binding = useProvider(form, 'LLM_BINDING')
  return (
    <ModelStep
      {...step}
      id="llm"
      form={form}
      keys={LLM_KEYS}
      secret="LLM_BINDING_API_KEY"
      ready={!!form.text('LLM_MODEL')}
      title="LLM principal"
      desc="Extrae entidades al ingerir y redacta las respuestas. Después puedes usar un modelo distinto para cada tarea en Ajustes › Conexiones."
    >
      {(refused) => (
        <>
          <ModelFields form={form} prefix="" fallback={binding} refused={refused} />
          {binding === 'bedrock' && <AwsFields form={form} />}
        </>
      )}
    </ModelStep>
  )
}

function EmbeddingStep({ form, ...step }: StepProps & { form: Form }) {
  useProvider(form, 'EMBEDDING_BINDING')
  const dimension = form.text('EMBEDDING_DIM')
  return (
    <ModelStep
      {...step}
      id="embedding"
      form={form}
      keys={EMBEDDING_KEYS}
      secret="EMBEDDING_BINDING_API_KEY"
      ready={!!form.text('EMBEDDING_MODEL') && !!dimension}
      title="Modelo de embeddings"
      desc="Convierte en vectores las entidades, las relaciones y los fragmentos. Cambiarlo después obliga a volver a calcularlos todos."
      extra={(r) =>
        r.dim &&
        String(r.dim) !== dimension && (
          <div>
            <Button kind="out" size="sm" onClick={() => form.set('EMBEDDING_DIM', String(r.dim))}>
              Usar las {r.dim} dimensiones del modelo
            </Button>
          </div>
        )
      }
    >
      {(refused) => (
        <>
          <EmbeddingFields form={form} refused={refused} />
          <SettingText
            form={form}
            name="EMBEDDING_DIM"
            label="Dimensiones"
            placeholder="3072"
            hint="las que devuelve el modelo"
          />
        </>
      )}
    </ModelStep>
  )
}

const stateOf = (w: Workspace) =>
  w.ready
    ? `${plural(w.entities, 'entidad', 'entidades')} · ${plural(w.documents, 'documento', 'documentos')}`
    : w.error
      ? `No arranca: ${w.error}`
      : 'Se abre al usarlo'

function WorkspaceStep({ setup, back, next }: StepProps) {
  const { workspace, setWorkspace } = useApp()
  const [list, setList] = useState<Workspace[]>([])
  const [creating, setCreating] = useState(false)
  const load = useCallback(() => {
    api
      .workspaces()
      .then((r) => setList(r.workspaces))
      .catch((e) =>
        toast({ kind: 'err', title: 'No se pudieron cargar los workspaces', text: errText(e) })
      )
  }, [])
  useEffect(load, [load])
  const chosen = workspace || setup?.default_workspace || ''
  return (
    <>
      <Card
        title="Workspace"
        desc="Cada workspace tiene su grafo, sus vectores, sus documentos y sus ajustes. El que se usa por defecto lo fija la variable WORKSPACE del servicio."
      >
        <div className="choices" role="radiogroup" aria-label="Workspace">
          {list.map((w) => (
            <label key={w.id} className={chosen === w.id ? 'on' : ''}>
              <input
                type="radio"
                name="setup-ws"
                checked={chosen === w.id}
                onChange={() => setWorkspace(w.id)}
              />
              <span className="grow">
                <b>{w.id}</b>
                {w.default && <span className="badge">Por defecto</span>}
                <span className="small muted">{stateOf(w)}</span>
              </span>
            </label>
          ))}
        </div>
        <div>
          <Button kind="out" icon={<Plus size={16} />} onClick={() => setCreating(true)}>
            Nuevo workspace
          </Button>
        </div>
      </Card>
      <Footer back={back}>
        <Button kind="pri" icon={<ArrowRight size={16} />} disabled={!chosen} onClick={next}>
          Continuar
        </Button>
      </Footer>
      <NewWorkspaceDialog
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(id) => {
          setWorkspace(id)
          load()
        }}
      />
    </>
  )
}

function DocumentStep({ setup, back }: StepProps) {
  const navigate = useNavigate()
  const workspace = useApp((s) => s.workspace) || setup?.default_workspace
  return (
    <>
      <Card
        title="Primer documento"
        desc={`Todo listo en ${workspace}. Añade contenido para llenar el grafo.`}
      >
        <div className="actions">
          <Action primary to="/documentos" icon={<Upload size={20} />} title="Subir documentos">
            El LLM extrae entidades y relaciones.
          </Action>
          <Action to="/api" icon={<Download size={20} />} title="Importar un grafo">
            JSON con entidades y relaciones, sin LLM.
          </Action>
        </div>
      </Card>
      <Footer back={back}>
        <Button
          kind="pri"
          icon={<Check size={16} />}
          onClick={() => {
            useApp.getState().bump()
            navigate('/')
          }}
        >
          Terminar e ir al grafo
        </Button>
      </Footer>
    </>
  )
}
