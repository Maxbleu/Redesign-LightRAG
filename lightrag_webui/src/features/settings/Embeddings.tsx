import { Check, RotateCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { JobProgress } from '@/components/JobProgress'
import { Button, Callout, Card, Dialog, KeyValues, Loading, TitleRow } from '@/components/ui'
import { api } from '@/lib/api'
import { errText } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { isLive, JOB_STATUS } from '@/lib/jobs'
import { toast, useApp } from '@/lib/store'
import type { Job, Workspace } from '@/lib/types'
import {
  Overrides,
  type PageProps,
  SaveBar,
  SettingFixed,
  SettingSwitch,
  SettingText,
  TestView
} from './form'
import { AWS_KEYS } from './keys'
import { EmbeddingFields } from './ModelFields'
import { useSettingsForm } from './useSettingsForm'
import { useTest } from './useTest'

const EMB_KEYS = [
  'EMBEDDING_BINDING',
  'EMBEDDING_MODEL',
  'EMBEDDING_DIM',
  'EMBEDDING_BINDING_HOST',
  'EMBEDDING_BINDING_API_KEY',
  'EMBEDDING_TOKEN_LIMIT',
  'EMBEDDING_SEND_DIM',
  'EMBEDDING_ASYMMETRIC',
  'EMBEDDING_DOCUMENT_PREFIX',
  'EMBEDDING_QUERY_PREFIX',
  'EMBEDDING_BATCH_NUM',
  'EMBEDDING_FUNC_MAX_ASYNC',
  'EMBEDDING_TIMEOUT',
  'COSINE_THRESHOLD',
  ...AWS_KEYS
]
const SPACE_KEYS = ['EMBEDDING_BINDING', 'EMBEDDING_MODEL', 'EMBEDDING_DIM']
/** No cambian el modelo, pero sí el vector que sale de cada texto guardado. */
const TEXT_KEYS = ['EMBEDDING_ASYMMETRIC', 'EMBEDDING_DOCUMENT_PREFIX']

/** Cómo distingue cada proveedor un documento de una consulta. */
const ASYMMETRIC: Record<string, string> = {
  gemini: 'Gemini lo hace con sus propios parámetros, sin prefijos',
  jina: 'Jina lo hace con sus propios parámetros, sin prefijos',
  voyageai: 'VoyageAI lo hace con sus propios parámetros, sin prefijos',
  bedrock: 'solo con los modelos Cohere Embed, sin prefijos',
  lollms: 'LoLLMs no lo admite'
}

/** El último trabajo de un tipo, seguido de cerca mientras está en marcha. */
function useJobWatch(ws: string | undefined, kind: string) {
  const epoch = useApp((s) => s.epoch)
  const [job, setJob] = useState<Job | null>(null)
  const [asked, setAsked] = useState(0)
  const live = isLive(job)
  useEffect(() => {
    if (!ws) return
    let alive = true
    const look = () => {
      api
        .jobs(ws)
        .then((r) => {
          if (alive) setJob(r.jobs.find((j) => j.kind === kind) || null)
        })
        .catch(() => undefined)
    }
    look()
    const t = live ? setInterval(look, 1500) : undefined
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [ws, kind, epoch, asked, live])
  return { job, poll: () => setAsked((n) => n + 1) }
}

export function EmbeddingsPage({ scopeKey, scope, setup, ws }: PageProps) {
  const form = useSettingsForm(scopeKey)
  const bump = useApp((s) => s.bump)
  const [wsInfo, setWsInfo] = useState<Workspace[]>([])
  const { result, testing, test, refused } = useTest(form, {
    id: 'embedding',
    ws,
    keys: EMB_KEYS,
    secret: 'EMBEDDING_BINDING_API_KEY'
  })
  const [confirm, setConfirm] = useState(false)
  const { job, poll } = useJobWatch(ws, 'reembed')
  const epoch = useApp((s) => s.epoch)
  useEffect(() => {
    api
      .workspaces()
      .then((r) => setWsInfo(r.workspaces))
      .catch(() => setWsInfo([]))
  }, [epoch, job?.id, job?.status])
  const cur = wsInfo.find((w) => w.id === ws)
  const binding = form.text('EMBEDDING_BINDING') || 'ollama'
  const spaceChanged = form.changed.some((k) => SPACE_KEYS.includes(k))
  const revector = form.changed.filter((k) => (spaceChanged ? SPACE_KEYS : TEXT_KEYS).includes(k))
  const running = isLive(job)
  const needsReembed = !!cur?.needs_reembed
  const unfinished = !needsReembed && job && ['failed', 'cancelled'].includes(job.status)
  const svc = setup?.service
  const reembed = async (target = ws) => {
    if (!target) return
    try {
      await api.reembed(target)
      toast({
        kind: 'info',
        title: `Re-embebiendo ${target}`,
        text: 'El progreso aparece en esta página y en Estado.'
      })
      poll()
    } catch (e) {
      toast({ kind: 'err', title: 'No se pudo empezar', text: errText(e) })
    }
  }
  const doSave = async (thenReembed: boolean) => {
    const r = await form.save(EMB_KEYS, !revector.length) // con otros vectores en marcha no hay vuelta atrás
    if (!r) return
    if (thenReembed || r.reembed_required) {
      if (thenReembed) await reembed()
      else
        toast({
          kind: 'info',
          title: 'Hay que re-embeber',
          text: 'El modelo o la dimensión han cambiado.'
        })
    } else if (r.error)
      toast({ kind: 'err', title: 'Guardado, pero el workspace no arranca', text: r.error })
    bump()
  }
  if (!form.view)
    return (
      <main className="gr-main">
        {form.loadError ? (
          <Callout kind="err" title="No se pudieron cargar los ajustes">
            {form.loadError}
          </Callout>
        ) : (
          <Loading />
        )}
      </main>
    )
  const others = wsInfo.filter((w) => w.id !== ws && w.needs_reembed)
  return (
    <>
      <main className="gr-main">
        <TitleRow
          title="Embeddings"
          sub="El modelo que vectoriza entidades, relaciones y fragmentos. Host, clave y tiempos se aplican al guardar; modelo y dimensión piden re-embeber."
          actions={scope}
        />
        <Overrides scopeKey={scopeKey} ws={ws} keys={EMB_KEYS} />
        {running && (
          <Card p16>
            <JobProgress
              key={job!.id}
              job={job!}
              label={job!.message || job!.title}
              unit="textos"
              stop="Cancelar trabajo"
              onStop={poll}
            >
              <p className="small muted" style={{ margin: 0 }}>
                Mientras dura, {ws} no responde consultas. Al terminar, vuelve a responder con los
                vectores nuevos.
              </p>
            </JobProgress>
          </Card>
        )}
        {unfinished && (
          <Callout kind="err" title="El último re-embebido no terminó">
            <span>{job.message.replace(/\.?$/, '.')} </span>
            <Button
              kind="pri"
              size="sm"
              icon={<RotateCw size={15} />}
              style={{ marginTop: 8 }}
              onClick={() => reembed()}
            >
              Re-embeber {ws}
            </Button>
          </Callout>
        )}
        {!running && needsReembed && (
          <Callout kind="err" title={`${ws} necesita re-embeberse`}>
            <span>
              Sus vectores son de otro modelo. Mientras tanto no responde consultas.
              {job?.status === 'failed' && ` ${job.message}`}{' '}
            </span>
            <Button
              kind="pri"
              size="sm"
              icon={<RotateCw size={15} />}
              style={{ marginTop: 8 }}
              onClick={() => reembed()}
            >
              Re-embeber {ws}
            </Button>
          </Callout>
        )}
        {others.length > 0 && !running && (
          <Callout title="Otros workspaces con vectores de otro modelo">
            {others.map((w) => (
              <span key={w.id} className="inline" style={{ marginTop: 6 }}>
                {w.id}
                <Button kind="out" size="xs" onClick={() => reembed(w.id)}>
                  Re-embeber
                </Button>
              </span>
            ))}
          </Callout>
        )}
        <Card
          title="Proveedor"
          desc="Los valores salen de las variables del servicio y pasan a editarse aquí; cada workspace puede heredarlos o tener los suyos."
        >
          <div className="fields pairs" style={{ ['--min' as any]: '240px' }}>
            <EmbeddingFields form={form} refused={refused} />
          </div>
        </Card>
        <Card title="Vectores">
          <div className="fields" style={{ ['--min' as any]: '220px' }}>
            <SettingText
              form={form}
              name="EMBEDDING_DIM"
              label="Dimensiones"
              placeholder="3072"
              hint="con el índice HNSW_HALFVEC, hasta 4000; con HNSW e IVFFLAT, hasta 2000"
            />
            <SettingText
              form={form}
              name="EMBEDDING_TOKEN_LIMIT"
              label="Límite de tokens por entrada"
              placeholder={
                ({ gemini: '2048', voyageai: '32000' } as Record<string, string>)[binding] || '8192'
              }
            />
          </div>
          <SettingSwitch
            form={form}
            name="EMBEDDING_SEND_DIM"
            label="Enviar «dimensions» al proveedor"
            desc="solo para modelos que permiten reducir la dimensión"
          />
          <SettingSwitch
            form={form}
            name="EMBEDDING_ASYMMETRIC"
            label="Asimétricos: distinguir documento y consulta"
            desc={
              ASYMMETRIC[binding] ||
              'para modelos que piden un prefijo en cada caso (p. ej. nomic-embed-text)'
            }
          />
          {form.bool('EMBEDDING_ASYMMETRIC') && !ASYMMETRIC[binding] && (
            <div className="fields" style={{ ['--min' as any]: '220px' }}>
              <SettingText
                form={form}
                name="EMBEDDING_DOCUMENT_PREFIX"
                label="Prefijo de documento"
                placeholder="search_document: "
                hint="NO_PREFIX si no lleva"
              />
              <SettingText
                form={form}
                name="EMBEDDING_QUERY_PREFIX"
                label="Prefijo de consulta"
                placeholder="search_query: "
                hint="NO_PREFIX si no lleva"
              />
            </div>
          )}
        </Card>
        <Card title="Rendimiento">
          <div className="fields" style={{ ['--min' as any]: '170px' }}>
            <SettingText
              form={form}
              name="EMBEDDING_BATCH_NUM"
              label="Tamaño de lote"
              placeholder="10"
            />
            <SettingText
              form={form}
              name="EMBEDDING_FUNC_MAX_ASYNC"
              label="Concurrencia"
              placeholder="8"
            />
            <SettingText
              form={form}
              name="EMBEDDING_TIMEOUT"
              label="Tiempo de espera (s)"
              placeholder="30"
            />
          </div>
        </Card>
        <Card
          title="Índice vectorial en Postgres"
          desc="El índice se crea con las tablas: su tipo y sus parámetros son variables del servicio y piden reiniciar."
        >
          <div className="fields pairs" style={{ ['--min' as any]: '150px' }}>
            <SettingFixed
              name="POSTGRES_VECTOR_INDEX_TYPE"
              label="Tipo de índice"
              value={svc?.vector_index_type || 'HNSW'}
            />
            <SettingFixed name="POSTGRES_HNSW_M" label="HNSW m" value={svc?.hnsw_m ?? 16} />
            <SettingFixed name="POSTGRES_HNSW_EF" label="HNSW ef" value={svc?.hnsw_ef ?? 64} />
            <SettingText
              form={form}
              name="COSINE_THRESHOLD"
              label="Umbral coseno"
              placeholder="0.2"
              hint="similitud mínima de un resultado"
            />
          </div>
        </Card>
        <SaveBar
          form={form}
          keys={EMB_KEYS}
          onTest={test}
          testing={testing}
          onSave={() => (revector.length ? setConfirm(true) : doSave(false))}
        />
      </main>
      <aside className="gr-aside" aria-label="Estado del workspace">
        <Card title={`Espacio vectorial · ${ws}`} p16>
          <KeyValues
            rows={[
              [
                'Modelo',
                <span className="mono" key="m">
                  {cur?.embedding.model || form.view.values.EMBEDDING_MODEL?.value || '—'}
                </span>
              ],
              ['Dimensión', cur?.embedding.dim || form.view.values.EMBEDDING_DIM?.value || '—'],
              [
                'Índice',
                <span className="mono" key="i">
                  {svc?.vector_index_type || 'HNSW'}
                </span>
              ],
              ['Entidades', cur?.entities ?? '—'],
              ['Relaciones', cur?.relations ?? '—'],
              [
                'Estado',
                running ? (
                  <span className="inline hl" key="s">
                    <RotateCw size={14} className="spin" />
                    Re-embebiendo
                  </span>
                ) : needsReembed ? (
                  <span className="danger" key="s">
                    Necesita re-embeber
                  </span>
                ) : cur?.error ? (
                  <span className="danger" key="s" title={cur.error}>
                    Error al abrir
                  </span>
                ) : (
                  <span className="inline end" key="s">
                    <Check size={15} />
                    Coincide con los ajustes
                  </span>
                )
              ]
            ]}
          />
        </Card>
        <Card
          title="Si cambias modelo o dimensión"
          desc="LightRAG se niega a servir con vectores de otro modelo; aquí se resuelve con un trabajo guiado."
          p16
        >
          <ol className="num steps">
            <li>Cambias modelo o dimensión y pulsas «Probar conexión».</li>
            <li>
              Al guardar, «Re-embeber» crea los vectores nuevos en segundo plano, con barra de
              progreso. Mientras dura, el workspace no responde consultas.
            </li>
            <li>Al terminar, el workspace vuelve a responder con el modelo nuevo.</li>
          </ol>
        </Card>
        <Card title="Prueba de conexión" p16>
          {result ? (
            <TestView r={result} />
          ) : (
            <p className="small muted" style={{ margin: 0 }}>
              Pulsa «Probar conexión»: envía un texto de prueba y comprueba la dimensión devuelta.
            </p>
          )}
        </Card>
        {job && !running && (
          <p className="small muted" style={{ margin: 0 }}>
            Último re-embebido: {(JOB_STATUS[job.status] || job.status).toLowerCase()} ·{' '}
            {formatDate(job.updated_at)}
          </p>
        )}
      </aside>
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={
          spaceChanged ? 'Cambiar el espacio vectorial' : 'Los vectores guardados son de antes'
        }
      >
        <p className="small" style={{ margin: 0, lineHeight: 1.55 }}>
          Has cambiado {revector.join(' y ')}.{' '}
          {spaceChanged
            ? `Los vectores actuales dejan de valer: hay que re-embeber ${scopeKey === '_global' ? 'cada workspace que use estos ajustes' : ws}. Mientras tanto, ese workspace no responde consultas.`
            : `${scopeKey === '_global' ? 'Los workspaces siguen respondiendo, pero sus vectores se calcularon' : `${ws} sigue respondiendo, pero sus vectores se calcularon`} con el ajuste anterior y las búsquedas pierden precisión hasta re-embeber.`}
        </p>
        <div className="inline end">
          <Button kind="ghost" onClick={() => setConfirm(false)}>
            Cancelar
          </Button>
          <Button
            kind="out"
            onClick={() => {
              setConfirm(false)
              doSave(false)
            }}
          >
            Solo guardar
          </Button>
          <Button
            kind="pri"
            icon={<RotateCw size={16} />}
            onClick={() => {
              setConfirm(false)
              doSave(true)
            }}
          >
            Guardar y re-embeber {ws}
          </Button>
        </div>
      </Dialog>
    </>
  )
}
