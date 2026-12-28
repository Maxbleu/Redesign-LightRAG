import { Folder, Loader2, Play, RotateCw } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, Callout, Card, KeyValues, StatusChip, TitleRow } from '@/components/ui'
import { PipelineCard } from '@/features/documents/PipelineCard'
import { api, lightrag } from '@/lib/api'
import { errText } from '@/lib/errors'
import { formatDate, plural } from '@/lib/format'
import { isLive, JOB_STATUS } from '@/lib/jobs'
import { toast, useApp } from '@/lib/store'
import type { Job, SetupStatus, Workspace } from '@/lib/types'

const JOB_KIND: Record<string, string> = { import: 'Importación', reembed: 'Re-embebido' }

export default function StatusPage() {
  const ws = useApp((s) => s.workspace)
  const epoch = useApp((s) => s.epoch)
  const pipe = useApp((s) => s.pipeline)
  const [jobs, setJobs] = useState<Job[]>([])
  const [setup, setSetup] = useState<SetupStatus | null>(null)
  const [wss, setWss] = useState<Workspace[]>([])
  const [health, setHealth] = useState<any>(null)
  const logRef = useRef<HTMLPreElement>(null)
  const load = useCallback(
    () =>
      Promise.allSettled([api.jobs(), api.setup(), api.workspaces(), lightrag.health()]).then(
        ([j, s, w, h]) => {
          if (j.status === 'fulfilled') setJobs(j.value.jobs)
          if (s.status === 'fulfilled') setSetup(s.value)
          if (w.status === 'fulfilled') setWss(w.value.workspaces)
          if (h.status === 'fulfilled') setHealth(h.value)
        }
      ),
    []
  )
  useEffect(() => {
    load()
    const t = setInterval(load, 3000)
    return () => clearInterval(t)
  }, [load, epoch])
  const logText = (pipe?.history_messages || []).slice(-80).join('\n')
  useEffect(() => {
    const el = logRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [logText])
  const running = jobs.filter(isLive)
  return (
    <div className="gr-body">
      <main className="gr-main">
        <TitleRow
          title="Estado"
          sub={`Pipeline de ingesta del workspace ${ws}, trabajos en segundo plano y salud del servicio. Se actualiza cada 3 s.`}
          actions={
            <Button kind="out" icon={<RotateCw size={16} />} onClick={load}>
              Actualizar
            </Button>
          }
        />
        <PipelineCard
          title={`Pipeline de ingesta · ${ws}`}
          actions={
            <Link to="/documentos" className="btn out">
              Ir a Documentos
            </Link>
          }
        >
          <pre
            ref={logRef}
            className="code"
            style={{ maxHeight: 280 }}
            aria-label="Registro del pipeline"
            tabIndex={0}
          >
            {logText || 'Sin mensajes.'}
          </pre>
        </PipelineCard>
        <Card
          title="Trabajos en segundo plano"
          desc="Importaciones y re-embebidos de todos los workspaces."
          p16
        >
          <div className="tbl-wrap">
            <table className="tbl jobs" aria-label="Trabajos">
              <thead>
                <tr>
                  <th scope="col" style={{ width: '34%' }}>
                    Trabajo
                  </th>
                  <th scope="col" style={{ width: '14%' }}>
                    Estado
                  </th>
                  <th scope="col" style={{ width: '24%' }}>
                    Progreso
                  </th>
                  <th scope="col" style={{ width: '14%' }}>
                    Actualizado
                  </th>
                  <th scope="col" className="r" style={{ width: '14%' }}>
                    <span className="sr">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {jobs.length === 0 && (
                  <tr>
                    <td colSpan={5} className="muted">
                      No hay trabajos todavía.
                    </td>
                  </tr>
                )}
                {jobs.map((j) => {
                  const live = isLive(j)
                  return (
                    <tr key={j.id}>
                      <th scope="row">
                        <div>{j.title}</div>
                        <div className="small muted" style={{ fontWeight: 400 }}>
                          {JOB_KIND[j.kind] || j.kind} · {j.workspace || '—'}
                        </div>
                      </th>
                      <td className="small">
                        {live ? (
                          <span className="inline hl">
                            <Loader2 size={14} className="spin" />
                            {JOB_STATUS[j.status]}
                          </span>
                        ) : (
                          <span className={j.status === 'failed' ? 'danger' : ''}>
                            {JOB_STATUS[j.status] || j.status}
                          </span>
                        )}
                      </td>
                      <td className="small">
                        {j.total ? (
                          <div className="stack g8">
                            <div
                              className="progress"
                              role="progressbar"
                              aria-valuenow={Math.round((j.done / j.total) * 100)}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-label={`Progreso de ${j.title}`}
                            >
                              <div
                                style={{ width: `${Math.min(100, (j.done / j.total) * 100)}%` }}
                              />
                            </div>
                            <span className="muted">
                              {j.done} de {j.total}
                              {j.message ? ` · ${j.message}` : ''}
                            </span>
                          </div>
                        ) : (
                          <span className="muted">{j.message || '—'}</span>
                        )}
                      </td>
                      <td className="small muted">{formatDate(j.updated_at)}</td>
                      <td className="r">
                        {live && j.status !== 'cancelling' && (
                          <Button
                            kind="dng"
                            size="xs"
                            onClick={async () => {
                              try {
                                await api.cancelJob(j.id)
                                load()
                              } catch (e) {
                                toast({
                                  kind: 'err',
                                  title: 'No se pudo cancelar',
                                  text: errText(e)
                                })
                              }
                            }}
                          >
                            Cancelar
                          </Button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {running.length > 0 && (
            <p className="small muted" style={{ margin: 0 }}>
              {running.length} en marcha.
            </p>
          )}
        </Card>
      </main>
      <aside className="gr-aside" aria-label="Salud del servicio">
        <Card title="Servicio" p16>
          <KeyValues
            rows={[
              [
                'Versión',
                [
                  health?.core_version && `LightRAG ${health.core_version}`,
                  setup?.service?.version && `API ${setup.service.version}`
                ]
                  .filter(Boolean)
                  .join(' · ') || '—'
              ],
              [
                'Postgres',
                setup?.database.connected
                  ? `${setup.database.server_version} · ${setup.database.latency_ms} ms`
                  : 'Sin conexión'
              ],
              ['Extensión vector', setup?.database.pgvector_version || 'No instalada'],
              ['Cifrado de claves', setup?.app_secret ? 'APP_SECRET presente' : 'Falta APP_SECRET'],
              ['Acceso', setup?.auth.accounts ? 'Con cuentas' : 'Invitado'],
              ['LLM', setup?.connections.llm?.summary || '—'],
              ['Embeddings', setup?.connections.embedding?.summary || '—']
            ]}
          />
          {setup?.needs_setup && (
            <Link to="/configurar" className="btn pri full">
              <Play size={16} />
              Abrir el asistente
            </Link>
          )}
        </Card>
        <Card title="Workspaces" p16>
          <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
            {wss.map((w) => (
              <li key={w.id} className="list-row" style={{ padding: '8px 0' }}>
                <span className="grow">
                  <span style={{ fontWeight: 600 }}>{w.id}</span>
                  <span className="small muted" style={{ display: 'block' }}>
                    {plural(w.entities, 'entidad', 'entidades')} ·{' '}
                    {plural(w.documents, 'documento', 'documentos')}
                  </span>
                </span>
                {w.rebuilding ? (
                  <StatusChip kind="run">Re-embebiendo</StatusChip>
                ) : w.needs_reembed ? (
                  <StatusChip kind="err">Re-embeber</StatusChip>
                ) : w.error ? (
                  <StatusChip kind="err">Error</StatusChip>
                ) : w.ready ? (
                  <StatusChip kind="ok">Abierto</StatusChip>
                ) : (
                  <StatusChip kind="none">Sin abrir</StatusChip>
                )}
              </li>
            ))}
          </ul>
          {wss.some((w) => w.error) && (
            <Callout kind="err" title="Hay workspaces con error">
              {wss
                .filter((w) => w.error)
                .map((w) => `${w.id}: ${w.error}`)
                .join(' · ')
                .slice(0, 400)}
            </Callout>
          )}
          <Link to="/ajustes/workspaces" className="btn out full">
            <Folder size={16} />
            Gestionar workspaces
          </Link>
        </Card>
      </aside>
    </div>
  )
}
