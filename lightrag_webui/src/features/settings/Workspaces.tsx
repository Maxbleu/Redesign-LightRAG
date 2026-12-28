import {
  Check,
  Download,
  Eraser,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCw,
  Trash2
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Button,
  Callout,
  Card,
  ConfirmDialog,
  Dialog,
  KeyValues,
  Menu,
  MenuItem,
  TextInput,
  TitleRow
} from '@/components/ui'
import { api } from '@/lib/api'
import { errText } from '@/lib/errors'
import { plural } from '@/lib/format'
import { toast, useApp } from '@/lib/store'
import type { SetupStatus, StorageStatus, Workspace } from '@/lib/types'
import { NewWorkspaceDialog } from './NewWorkspace'

/** Para qué sirve cada tabla, en el orden en que se leen. */
const PURPOSE: { re: RegExp; text: string }[] = [
  { re: /^lightrag_graph_/, text: 'Grafo en tablas planas, sin AGE' },
  { re: /^lightrag_vdb_/, text: 'Vectores' },
  { re: /^lightrag_doc_/, text: 'Documentos, fragmentos y estado de la ingesta' },
  {
    re: /^lightrag_(full_|entity_chunks|relation_chunks)/,
    text: 'De qué fragmentos sale cada entidad y relación'
  },
  { re: /^lightrag_llm_cache/, text: 'Caché de llamadas al LLM' },
  { re: /^graphrag_/, text: 'Ajustes, claves de API, workspaces y trabajos' },
  { re: /^lightrag_config/, text: 'Modelo y dimensión con que se crearon los vectores' },
  { re: /./, text: 'Uso interno' }
]
function grouped(tables: StorageStatus['tables']) {
  return PURPOSE.map((p, i) => {
    const own = tables.filter((t) => PURPOSE.findIndex((x) => x.re.test(t.table)) === i)
    return {
      text: p.text,
      names: own.map((t) => t.table),
      rows: own.reduce((s, t) => s + (t.per_workspace ? t.rows : 0), 0),
      shared: own.length > 0 && own.every((t) => !t.per_workspace)
    }
  }).filter((g) => g.names.length)
}
/** «lightrag_vdb_chunks_modelo_1024d · _entity_… · _relation_…»: lo que comparten todas solo se escribe una vez. */
function short(names: string[]) {
  const parts = names.map((n) => n.split('_'))
  const size = Math.min(...parts.map((p) => p.length))
  const same = (at: (p: string[]) => string) => parts.every((p) => at(p) === at(parts[0]))
  let head = 0
  while (head < size - 1 && same((p) => p[head])) head++
  let tail = 0
  while (tail < size - head - 1 && same((p) => p[p.length - 1 - tail])) tail++
  return parts
    .map((p, i) =>
      i ? `_${p.slice(head, p.length - tail).join('_')}${tail ? '_…' : ''}` : names[0]
    )
    .join(' · ')
}

function StateBadge({ w }: { w: Workspace }) {
  if (w.rebuilding)
    return (
      <span className="badge hl">
        <Loader2 size={12} className="spin" />
        Re-embebiendo
      </span>
    )
  if (w.needs_reembed)
    return (
      <span className="badge danger" title={w.error || ''}>
        Hay que re-embeber
      </span>
    )
  return w.error ? (
    <span className="badge danger" title={w.error}>
      No arranca
    </span>
  ) : null
}

export function WorkspacesPage({ setup, ws }: { setup: SetupStatus | null; ws: string }) {
  const navigate = useNavigate()
  const setWorkspace = useApp((s) => s.setWorkspace)
  const epoch = useApp((s) => s.epoch)
  const [list, setList] = useState<Workspace[]>([])
  const [storage, setStorage] = useState<StorageStatus | null>(null)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<Workspace | null>(null)
  const [clearing, setClearing] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [testing, setTesting] = useState(false)
  const load = useCallback(() => {
    api
      .workspaces()
      .then((r) => setList(r.workspaces))
      .catch((e) =>
        toast({ kind: 'err', title: 'No se pudieron cargar los workspaces', text: errText(e) })
      )
    api
      .storage(ws || undefined)
      .then(setStorage)
      .catch(() => setStorage(null))
  }, [ws])
  useEffect(() => {
    load()
  }, [load, epoch])
  const download = async (id: string) => {
    try {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(await api.exportWorkspace(id), null, 2)], {
          type: 'application/json'
        })
      )
      a.download = `${id}-grafo.json`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 2000)
    } catch (e) {
      toast({ kind: 'err', title: 'No se pudo exportar', text: errText(e) })
    }
  }
  const reembed = async (id: string) => {
    try {
      await api.reembed(id)
      toast({
        kind: 'info',
        title: `Re-embebiendo ${id}`,
        text: 'El progreso está en Estado. Mientras dura, no responde consultas.'
      })
      load()
    } catch (e) {
      toast({ kind: 'err', title: 'No se pudo empezar', text: errText(e) })
    }
  }
  const test = async () => {
    setTesting(true)
    try {
      const r = await api.testConnection('postgres', ws)
      toast(
        r.ok
          ? { kind: 'ok', title: 'Postgres responde', text: r.detail }
          : { kind: 'err', title: 'Postgres no responde', text: r.error }
      )
      load()
    } catch (e) {
      toast({ kind: 'err', title: 'No se pudo probar', text: errText(e) })
    } finally {
      setTesting(false)
    }
  }
  const isDefault = !!list.find((w) => w.id === ws)?.default
  const content = (id: string | null) => {
    const w = list.find((x) => x.id === id)
    return w
      ? `${plural(w.entities, 'entidad', 'entidades')}, ${plural(w.relations, 'relación', 'relaciones')} y ${plural(w.documents, 'documento', 'documentos')}`
      : 'todos sus datos'
  }
  const db = storage?.database
  return (
    <>
      <main className="gr-main">
        <TitleRow
          title="Workspaces y almacenamiento"
          sub="Un solo Postgres, varios workspaces aislados."
        />
        <Card
          title="Workspaces"
          desc="Cada workspace aísla grafo, vectores, documentos y ajustes. Se cambia desde la cabecera, sin reiniciar el servicio."
        >
          <table className="tbl spaces" aria-label="Workspaces">
            <thead>
              <tr>
                <th scope="col">Nombre</th>
                <th scope="col" className="r hide-sm">
                  Entidades
                </th>
                <th scope="col" className="r hide-sm">
                  Relaciones
                </th>
                <th scope="col" className="hide-sm">
                  Embedding
                </th>
                <th scope="col">
                  <span className="sr">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map((w) => (
                <tr key={w.id}>
                  <th scope="row">
                    <span className="inline">
                      {w.id}
                      {w.id === ws && (
                        <span className="badge" style={{ borderColor: 'var(--ctl)' }}>
                          Activo
                        </span>
                      )}
                      {w.default && <span className="badge">Por defecto</span>}
                      <StateBadge w={w} />
                    </span>
                    {w.description && <span className="small muted about">{w.description}</span>}
                  </th>
                  <td className="r hide-sm">{w.entities || '—'}</td>
                  <td className="r hide-sm">{w.relations || '—'}</td>
                  <td className="muted hide-sm">
                    {w.inherits ? (
                      <span>hereda ajustes globales</span>
                    ) : (
                      <>
                        <span>{w.embedding.model || '—'}</span>
                        {w.embedding.dim && (
                          <>
                            {' '}
                            · <span>{w.embedding.dim}</span>
                          </>
                        )}
                      </>
                    )}
                  </td>
                  <td>
                    <div className="inline end" style={{ gap: 6 }}>
                      <Button
                        kind="out"
                        size="s34"
                        aria-label={`Abrir el workspace ${w.id}`}
                        onClick={() => {
                          setWorkspace(w.id)
                          navigate('/')
                        }}
                      >
                        Abrir
                      </Button>
                      <Menu
                        button={(props) => (
                          <button
                            type="button"
                            className="hbtn s"
                            aria-label={`Más acciones de ${w.id}`}
                            {...props}
                          >
                            <MoreHorizontal size={16} />
                          </button>
                        )}
                      >
                        <MenuItem icon={<Pencil size={16} />} onClick={() => setEditing(w)}>
                          Cambiar la descripción
                        </MenuItem>
                        <MenuItem
                          icon={<RotateCw size={16} />}
                          disabled={w.rebuilding}
                          onClick={() => reembed(w.id)}
                        >
                          Re-embeber
                        </MenuItem>
                        <MenuItem icon={<Download size={16} />} onClick={() => download(w.id)}>
                          Exportar el grafo (JSON)
                        </MenuItem>
                        <div className="menu-sep" />
                        <MenuItem
                          icon={<Eraser size={16} />}
                          style={{ color: 'var(--dng)' }}
                          onClick={() => setClearing(w.id)}
                        >
                          Vaciar datos
                        </MenuItem>
                        {!w.default && (
                          <MenuItem
                            icon={<Trash2 size={16} />}
                            style={{ color: 'var(--dng)' }}
                            onClick={() => setDeleting(w.id)}
                          >
                            Eliminar workspace
                          </MenuItem>
                        )}
                      </Menu>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Button
            kind="pri"
            className="full"
            icon={<Plus size={16} />}
            onClick={() => setCreating(true)}
          >
            Nuevo workspace
          </Button>
        </Card>
        <Card
          title="PostgreSQL · único servicio"
          desc="Grafo, vectores, documentos, caché, ajustes y claves viven aquí."
          actions={
            <Button kind="out" icon={<RotateCw size={16} />} busy={testing} onClick={test}>
              Probar conexión
            </Button>
          }
        >
          {db?.connected ? (
            <div className="inline" style={{ fontWeight: 500 }}>
              <Check size={16} />
              Conectado · PostgreSQL {db.server_version} · {db.latency_ms} ms
            </div>
          ) : (
            storage && (
              <Callout kind="err" title="Sin conexión con Postgres">
                Revisa DATABASE_URL en las variables del servicio.
              </Callout>
            )
          )}
          <table className="tbl tables" aria-label={`Tablas de Postgres y filas de ${ws}`}>
            <tbody>
              {storage && !storage.tables.length && (
                <tr>
                  <td className="muted">Las tablas se crean al configurar los embeddings.</td>
                </tr>
              )}
              {grouped(storage?.tables || []).map((g) => (
                <tr key={g.text}>
                  <th scope="row" className="mono" title={g.names.join('\n')}>
                    {short(g.names)}
                  </th>
                  <td className="muted">{g.text}</td>
                  <td className="r muted">{g.shared ? '' : plural(g.rows, 'fila', 'filas')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </main>
      <aside className="gr-aside" aria-label="Vectores, copias y reseteos">
        <Card
          title="Índice de vectores"
          desc="Los vectores se guardan y se buscan dentro de Postgres, con la extensión vector."
          p16
        >
          <KeyValues
            rows={[
              ['Extensión vector', setup?.database.pgvector_version || 'No instalada'],
              [
                'Tipo de índice',
                <span className="mono" key="i">
                  {setup?.service?.vector_index_type || 'HNSW'}
                </span>
              ],
              [
                'HNSW m · ef',
                <span className="mono" key="m">
                  {setup?.service?.hnsw_m ?? 16} · {setup?.service?.hnsw_ef ?? 64}
                </span>
              ]
            ]}
          />
          {setup && !setup.database.pgvector_version && (
            <Callout kind="err" title="Falta la extensión vector">
              Usa la plantilla de Postgres con pgvector de Railway.
            </Callout>
          )}
        </Card>
        <Card
          title="Copias y reseteos"
          desc="Vaciar y eliminar piden confirmación escribiendo el nombre del workspace."
          p16
        >
          <p className="small" style={{ margin: 0, lineHeight: 1.5 }}>
            Los ajustes y las claves viven en Postgres: vaciar datos o reiniciar el servicio no los
            borra.
          </p>
          <div className="stack g8">
            <Button
              kind="out"
              icon={<Download size={16} />}
              className="full"
              disabled={!ws}
              onClick={() => download(ws)}
            >
              Exportar {ws}
            </Button>
            <Button
              kind="dng"
              icon={<Eraser size={16} />}
              className="full"
              disabled={!ws}
              onClick={() => setClearing(ws)}
            >
              Vaciar datos de {ws}
            </Button>
            <Button
              kind="dng"
              icon={<Trash2 size={16} />}
              className="full"
              disabled={!ws || isDefault}
              onClick={() => setDeleting(ws)}
            >
              Eliminar {ws}
            </Button>
          </div>
          {isDefault && (
            <p className="small muted" style={{ margin: 0 }}>
              {ws} es el workspace por defecto y no se puede eliminar: se fija con WORKSPACE en
              Railway.
            </p>
          )}
        </Card>
      </aside>
      <NewWorkspaceDialog
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(id) => {
          load()
          setWorkspace(id)
        }}
      />
      <Dialog
        open={!!editing}
        onClose={() => setEditing(null)}
        title={`Descripción de ${editing?.id}`}
      >
        {editing && (
          <EditDescription
            w={editing}
            onDone={() => {
              setEditing(null)
              load()
            }}
          />
        )}
      </Dialog>
      <ConfirmDialog
        open={!!clearing}
        onClose={() => setClearing(null)}
        title={`Vaciar datos de ${clearing}`}
        word={clearing || ''}
        action="Vaciar datos"
        text={
          <>
            Se borran {content(clearing)} de <b>{clearing}</b>, con sus vectores y su caché. Los
            ajustes se conservan. No se puede deshacer.
          </>
        }
        onConfirm={async () => {
          try {
            const { deleted_rows } = await api.clearWorkspace(clearing!)
            toast({
              kind: 'ok',
              title: `${clearing} vaciado`,
              text: plural(
                Object.values(deleted_rows).reduce((a, b) => a + b, 0),
                'fila borrada',
                'filas borradas'
              )
            })
            useApp.getState().bump()
          } catch (e) {
            toast({ kind: 'err', title: 'No se pudo vaciar', text: errText(e) })
          }
        }}
      />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={`Eliminar ${deleting}`}
        word={deleting || ''}
        action="Eliminar workspace"
        text={
          <>
            Se borran {content(deleting)}, los ajustes y las claves de API ligadas a{' '}
            <b>{deleting}</b>. No se puede deshacer.
          </>
        }
        onConfirm={async () => {
          try {
            await api.deleteWorkspace(deleting!)
            toast({ kind: 'ok', title: `${deleting} eliminado` })
            if (deleting === ws) setWorkspace(setup?.default_workspace || '')
            else load()
          } catch (e) {
            toast({ kind: 'err', title: 'No se pudo eliminar', text: errText(e) })
          }
        }}
      />
    </>
  )
}

function EditDescription({ w, onDone }: { w: Workspace; onDone: () => void }) {
  const [d, setD] = useState(w.description)
  const [busy, setBusy] = useState(false)
  return (
    <>
      <TextInput label="Descripción" value={d} onChange={(e) => setD(e.target.value)} />
      <div className="inline end">
        <Button kind="ghost" onClick={onDone}>
          Cancelar
        </Button>
        <Button
          kind="pri"
          busy={busy}
          onClick={async () => {
            setBusy(true)
            try {
              await api.updateWorkspace(w.id, d)
              onDone()
            } catch (e) {
              toast({ kind: 'err', title: 'No se pudo guardar', text: errText(e) })
            } finally {
              setBusy(false)
            }
          }}
        >
          Guardar
        </Button>
      </div>
    </>
  )
}
