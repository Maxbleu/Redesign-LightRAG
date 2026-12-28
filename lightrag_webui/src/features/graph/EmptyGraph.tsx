import { ArrowRight, Check, CircleDashed, Download, Play, Plus, Upload } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Action, Button, Dialog, Field, Progress, TextInput } from '@/components/ui'
import { api, lightrag } from '@/lib/api'
import { errText } from '@/lib/errors'
import { plural } from '@/lib/format'
import { deleting, ingest, type Ingest } from '@/lib/pipeline'
import { toast, useApp } from '@/lib/store'
import type { DocList, SetupStatus } from '@/lib/types'

type Step = { ok: boolean; title: string; text: string; to: string; verb?: string }
type Counts = DocList['status_counts']

function firstSteps(setup: SetupStatus | null, ws: string): Step[] {
  const { llm, embedding } = setup?.connections || {}
  const on = (c?: { state: string }) => !!c && c.state !== 'none'
  return [
    {
      ok: !!setup?.database.connected,
      title: 'Base de datos conectada',
      text: setup?.database.pgvector_version
        ? `PostgreSQL · pgvector ${setup.database.pgvector_version}`
        : 'PostgreSQL',
      to: '/configurar'
    },
    {
      ok: !!setup?.database.connected,
      title: 'Workspace creado',
      text: ws,
      to: '/ajustes/workspaces'
    },
    {
      ok: on(llm),
      title: 'Modelo de lenguaje',
      text: on(llm) ? llm!.summary : 'Extrae entidades y responde.',
      to: '/ajustes/conexiones'
    },
    {
      ok: on(embedding),
      title: 'Embeddings',
      text: on(embedding) ? embedding!.summary : 'Vectoriza entidades y fragmentos.',
      to: '/ajustes/embeddings'
    }
  ]
}

/** El último paso y la frase de la pantalla: un grafo vacío no significa lo mismo con documentos leyéndose, leídos o fallidos. */
function firstDocument(docs: Counts | null, reading: Ingest | null): { step: Step; lead: string } {
  const step = (ok: boolean, text: string, verb?: string): Step => ({
    ok,
    title: 'Primer documento',
    text,
    to: '/documentos',
    verb
  })
  if (reading)
    return {
      step: step(false, `${reading.title} · ${reading.pct} %`, 'Ver'),
      lead: 'El LLM está leyendo los documentos. Las entidades aparecen aquí en cuanto termina el primero.'
    }
  if (docs?.processed)
    return {
      step: step(true, plural(docs.processed, 'documento leído', 'documentos leídos')),
      lead: 'Los documentos están leídos, pero no han dado entidades. Revisa los tipos de entidad y el modelo de extracción.'
    }
  if (docs?.failed)
    return {
      step: step(false, plural(docs.failed, 'documento fallido', 'documentos fallidos'), 'Revisar'),
      lead: 'La lectura de los documentos falló. En Documentos está el motivo y se pueden reprocesar.'
    }
  return {
    step: docs?.all
      ? step(false, plural(docs.all, 'documento pendiente', 'documentos pendientes'), 'Ver')
      : step(false, 'Sube un archivo o escanea una carpeta.', 'Añadir'),
    lead: 'Sube documentos y el LLM extraerá las entidades y relaciones, o importa un grafo que ya tengas sin pasar por el LLM.'
  }
}

/** Workspace sin entidades: qué falta y por dónde empezar. */
export function EmptyGraph({
  setup,
  onCreated
}: {
  setup: SetupStatus | null
  onCreated: () => void
}) {
  const ws = useApp((s) => s.workspace) || setup?.default_workspace || ''
  const [creating, setCreating] = useState(false)
  const pipeline = useApp((s) => s.pipeline)
  const busy = !!pipeline?.busy
  const [docs, setDocs] = useState<Counts | null>(null)
  useEffect(() => {
    let current = true
    api
      .documents({ page_size: 1 })
      .then((r) => {
        if (current) setDocs(r.status_counts)
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [ws, busy])
  const { step, lead } = firstDocument(docs, deleting(pipeline) ? null : ingest(pipeline))
  const steps = [...firstSteps(setup, ws), step]
  const done = steps.filter((s) => s.ok).length
  return (
    <div className="gr-body">
      <main className="stage dotted empty-graph">
        <p className="small muted corner">0 entidades · 0 relaciones · workspace {ws}</p>
        <div className="center">
          <svg width="240" height="120" viewBox="0 0 240 120" fill="none" aria-hidden="true">
            <g stroke="var(--edge)" strokeWidth="1.6" strokeDasharray="4 5">
              <path d="M60 64L120 30L182 70Z" />
            </g>
            <g stroke="var(--ctl)" strokeWidth="1.8" strokeDasharray="4 4" fill="var(--bg)">
              <circle cx="60" cy="64" r="16" />
              <circle cx="120" cy="30" r="12" />
              <circle cx="182" cy="70" r="20" />
            </g>
          </svg>
          <h1 className="h1">Tu grafo está vacío</h1>
          <p className="muted">{lead}</p>
          <div className="actions">
            <Action primary to="/documentos" icon={<Upload size={20} />} title="Subir documentos">
              El LLM extrae entidades y relaciones.
            </Action>
            <Action to="/api" icon={<Download size={20} />} title="Importar un grafo">
              JSON con entidades y relaciones, sin LLM.
            </Action>
            <Action
              onClick={() => setCreating(true)}
              icon={<Plus size={20} />}
              title="Crear una entidad"
            >
              Empieza a mano, de una en una.
            </Action>
          </div>
        </div>
        <div className="ask">
          <div className="inline nowrap">
            <label htmlFor="e-q" className="sr">
              Pregunta al grafo
            </label>
            <input
              id="e-q"
              className="input bare"
              disabled
              placeholder="Añade datos para preguntar al grafo"
            />
            <button type="button" className="btn" disabled aria-label="Enviar consulta">
              <ArrowRight size={18} />
            </button>
          </div>
        </div>
      </main>
      <aside className="graph-aside" aria-label="Primeros pasos">
        <div className="intro">
          <h2>Primeros pasos</h2>
          <p className="small muted">
            {done} de 5 completados. El grafo se llena cuando haya un modelo y un documento.
          </p>
        </div>
        <Progress label="Configuración" value={(done / steps.length) * 100} />
        <ul className="first-steps">
          {steps.map((s) => (
            <li key={s.title}>
              {s.ok ? <Check size={16} /> : <CircleDashed size={16} className="muted" />}
              <span className="grow">
                <b>{s.title}</b>
                <span className="small muted">{s.text}</span>
              </span>
              {!s.ok && (
                <Link
                  to={s.to}
                  className="link small"
                  aria-label={`${s.verb || 'Configurar'}: ${s.title}`}
                >
                  {s.verb || 'Configurar'}
                </Link>
              )}
            </li>
          ))}
        </ul>
        <Link to="/configurar" className="btn out full">
          <Play size={16} />
          Abrir el asistente
        </Link>
      </aside>
      <CreateEntity open={creating} onClose={() => setCreating(false)} onCreated={onCreated} />
    </div>
  )
}

function CreateEntity({
  open,
  onClose,
  onCreated
}: {
  open: boolean
  onClose: () => void
  onCreated: () => void
}) {
  const [name, setName] = useState('')
  const [type, setType] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const create = async () => {
    setBusy(true)
    try {
      await lightrag.createEntity(name.trim(), {
        entity_type: type.trim() || 'UNKNOWN',
        description: description.trim()
      })
      onClose()
      onCreated()
    } catch (e) {
      toast({ kind: 'err', title: 'No se pudo crear', text: errText(e) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onClose={onClose} title="Crear una entidad">
      <div className="fields" style={{ ['--min' as any]: '160px' }}>
        <TextInput label="Nombre" value={name} onChange={(e) => setName(e.target.value)} />
        <TextInput
          label="Tipo"
          value={type}
          onChange={(e) => setType(e.target.value)}
          mono
          hint="Por ejemplo, driver"
        />
      </div>
      <Field id="ce-desc" label="Descripción" hint="Con ella se calcula el vector de la entidad.">
        <textarea
          id="ce-desc"
          className="textarea"
          rows={4}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </Field>
      <div className="inline end">
        <Button kind="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button
          kind="pri"
          busy={busy}
          disabled={!name.trim() || !description.trim()}
          onClick={create}
        >
          Crear
        </Button>
      </div>
    </Dialog>
  )
}
