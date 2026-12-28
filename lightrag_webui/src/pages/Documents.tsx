import {
  Eraser,
  File,
  Folder,
  List,
  MoreHorizontal,
  Pencil,
  RotateCw,
  SearchX,
  SlidersHorizontal,
  Trash2,
  Upload,
  X
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Callout, ConfirmDialog, Empty, Menu, MenuItem, TitleRow } from '@/components/ui'
import { AddCard } from '@/features/documents/AddCard'
import { DocAside } from '@/features/documents/Aside'
import {
  FormatsDialog,
  InsertTextDialog,
  LogDialog,
  TextDialog
} from '@/features/documents/Dialogs'
import { DocTable } from '@/features/documents/DocTable'
import { Filters } from '@/features/documents/Filters'
import { Pager } from '@/features/documents/Pager'
import { PipelineCard } from '@/features/documents/PipelineCard'
import { useUploads } from '@/features/documents/useUploads'
import { useView } from '@/features/documents/useView'
import { api, lightrag } from '@/lib/api'
import { errText } from '@/lib/errors'
import { plural } from '@/lib/format'
import { ingest, refreshPipeline } from '@/lib/pipeline'
import { type NewToast, toast, useApp } from '@/lib/store'
import type { Doc, DocList } from '@/lib/types'

export default function DocumentsPage() {
  const ws = useApp((s) => s.workspace)
  const epoch = useApp((s) => s.epoch)
  const pipe = useApp((s) => s.pipeline)
  const navigate = useNavigate()
  const [view, change] = useView()
  const { q, type, status, sort, rows, page, doc: docId } = view
  const [list, setList] = useState<DocList | null>(null)
  const [error, setError] = useState('')
  const [text, setText] = useState(q)
  const [selected, setSelected] = useState<Map<string, Doc>>(new Map())
  const [elsewhere, setElsewhere] = useState<{ id: string; doc: Doc | null } | null>(null)
  const [dialog, setDialog] = useState<'insert' | 'log' | 'formats' | null>(null)
  const [reading, setReading] = useState<Doc | null>(null)
  const [deleting, setDeleting] = useState<Doc[] | null>(null)
  const files = useRef<HTMLInputElement>(null)
  const turn = useRef(0)

  const load = useCallback(() => {
    const mine = ++turn.current
    api
      .documents({ q, status, type: type || undefined, sort, page, page_size: Number(rows) })
      .then((found) => {
        if (mine !== turn.current) return
        setList(found)
        setError('')
        if (page > found.pagination.total_pages)
          change({ page: String(found.pagination.total_pages) })
      })
      .catch((e) => {
        if (mine === turn.current) setError(errText(e))
      })
  }, [q, status, type, sort, page, rows, change])
  // un documento corto entra y termina entre dos consultas del pipeline: se nota en que la última tanda empezó a otra hora
  const batch = pipe?.job_start
  useEffect(() => {
    load()
  }, [load, epoch, batch])

  // la ingesta mueve la lista: se repasa mientras trabaja y al terminar
  const now = ingest(pipe)
  const busy = !!now
  useEffect(() => {
    if (!busy) return
    const t = setInterval(load, 4000)
    return () => {
      clearInterval(t)
      load()
    }
  }, [busy, load])

  // lo escrito llega a la URL cuando se deja de teclear
  const [seen, setSeen] = useState(q)
  if (seen !== q) {
    setSeen(q)
    if (text.trim() !== q) setText(q)
  }
  useEffect(() => {
    if (text.trim() === q) return
    const t = setTimeout(() => change({ q: text.trim() }), 250)
    return () => clearTimeout(t)
  }, [text, q, change])

  // al cambiar de workspace no valen ni la selección ni el documento abierto, salvo que se llegue con otro
  const before = useRef({ ws, docId })
  useEffect(() => {
    const last = before.current
    before.current = { ws, docId }
    if (last.ws === ws) return
    setSelected(new Map())
    change({ type: '', page: '', ...(last.docId === docId ? { doc: '' } : {}) })
  }, [ws, docId, change])

  // el documento abierto puede no estar en la página que se ve
  const here = list?.documents.find((d) => d.id === docId)
  useEffect(() => {
    if (!docId || !list || here) return
    let alive = true
    const done = (doc: Doc | null) => {
      if (alive) setElsewhere({ id: docId, doc })
    }
    api
      .documents({ q: docId, page_size: 5 })
      .then((r) => done(r.documents.find((d) => d.id === docId) || null))
      .catch(() => done(null))
    return () => {
      alive = false
    }
  }, [docId, list, here])
  const other = elsewhere?.id === docId ? elsewhere : null
  const open = here || other?.doc || null

  const { sent, upload, drop } = useUploads(() => {
    refreshPipeline()
    load()
  })
  const act = async (fail: string, action: () => Promise<any>, tell: (r: any) => NewToast) => {
    try {
      toast(tell(await action()))
    } catch (e) {
      toast({ kind: 'err', title: fail, text: errText(e) })
    }
    refreshPipeline()
    setTimeout(load, 700)
  }
  const reprocess = () =>
    act('No se pudo reprocesar', lightrag.reprocessFailed, () => ({
      kind: 'ok',
      title: 'Reprocesando los documentos fallidos',
      text: 'Se repiten todos los del workspace. Lo que el LLM ya respondió no se vuelve a pagar.'
    }))
  const scan = () =>
    act('No se pudo escanear', lightrag.scan, (r) =>
      r?.status === 'scanning_started'
        ? {
            kind: 'ok',
            title: 'Escaneando la carpeta de entrada',
            text: 'Los archivos nuevos entran en cola.'
          }
        : {
            kind: 'err',
            title: 'Ahora no se puede escanear',
            text: 'El pipeline está trabajando. Espera a que termine.'
          }
    )
  const remove = (docs: Doc[]) =>
    act(
      'No se pudo borrar',
      () => lightrag.deleteDocs(docs.map((d) => d.id)),
      (r) => {
        if (r?.status !== 'deletion_started')
          return {
            kind: 'err',
            title: 'Ahora no se puede borrar',
            text: 'El pipeline está trabajando. Espera a que termine o cancélalo.'
          }
        setSelected(new Map())
        if (docs.some((d) => d.id === docId)) change({ doc: '' })
        return {
          kind: 'ok',
          title: docs.length === 1 ? 'Borrando el documento' : `Borrando ${docs.length} documentos`
        }
      }
    )
  const forget = () =>
    act('No se pudo vaciar la caché', lightrag.clearQueryCache, (r) => ({
      kind: 'ok',
      title: 'Caché de respuestas vacía',
      text: `${plural(r?.deleted || 0, 'respuesta borrada', 'respuestas borradas')}. Los documentos no se tocan.`
    }))

  const docs = list?.documents || []
  const total = list?.pagination.total_count || 0
  const pages = list?.pagination.total_pages || 1
  const failed = list?.status_counts.failed || 0
  const pick = (all: Doc[], on: boolean) =>
    setSelected((old) => {
      const next = new Map(old)
      all.forEach((d) => (on ? next.set(d.id, d) : next.delete(d.id)))
      return next
    })
  const filtered = !!(q || type || status !== 'all')

  return (
    <div className="gr-body">
      <main className="gr-main">
        <TitleRow
          title="Documentos"
          sub={`Workspace ${ws}${list ? ` · ${plural(list.workspace.documents, 'documento', 'documentos')} · ${plural(list.workspace.chunks, 'fragmento', 'fragmentos')}` : ''}. El LLM extrae entidades y relaciones de cada uno.`}
          actions={
            <div className="inline doc-acts">
              <Button kind="pri" icon={<Upload size={16} />} onClick={() => files.current?.click()}>
                Subir archivos
              </Button>
              <input
                ref={files}
                type="file"
                multiple
                hidden
                onChange={(e) => {
                  if (e.target.files?.length) upload(e.target.files)
                  e.target.value = ''
                }}
              />
              <Button kind="out" icon={<Folder size={16} />} onClick={scan}>
                Escanear carpeta
              </Button>
              <Button kind="out" icon={<Pencil size={16} />} onClick={() => setDialog('insert')}>
                Insertar texto
              </Button>
              <Menu
                button={(props) => (
                  <button
                    type="button"
                    className="hbtn"
                    aria-label="Más acciones de documentos"
                    {...props}
                  >
                    <MoreHorizontal size={18} />
                  </button>
                )}
              >
                <MenuItem icon={<RotateCw size={16} />} disabled={!failed} onClick={reprocess}>
                  Reprocesar fallidos{failed ? ` (${failed})` : ''}
                </MenuItem>
                <MenuItem icon={<Eraser size={16} />} onClick={forget}>
                  Vaciar la caché de respuestas
                </MenuItem>
                <div className="menu-sep" />
                <MenuItem
                  icon={<SlidersHorizontal size={16} />}
                  onClick={() => navigate('/ajustes/workspaces')}
                >
                  Gestionar el workspace
                </MenuItem>
              </Menu>
            </div>
          }
        />
        <div className="cols" style={{ gap: 16 }}>
          <AddCard
            sent={sent}
            onFiles={upload}
            onDrop={drop}
            onFormats={() => setDialog('formats')}
          />
          <PipelineCard
            actions={
              <>
                <Button
                  kind="ghost"
                  className="at-start"
                  icon={<List size={16} />}
                  onClick={() => setDialog('log')}
                >
                  Ver registro
                </Button>
                {!busy && failed > 0 && (
                  <Button kind="out" icon={<RotateCw size={16} />} onClick={reprocess}>
                    Reprocesar {plural(failed, 'fallido', 'fallidos')}
                  </Button>
                )}
              </>
            }
          >
            <p className="small muted" style={{ margin: 0 }}>
              Un solo pipeline por workspace. Los envíos nuevos entran en cola.
            </p>
          </PipelineCard>
        </div>

        <Filters view={view} change={change} list={list} text={text} onText={setText} />

        <section aria-label="Lista de documentos" className="card list-card">
          {selected.size > 0 && (
            <div role="region" aria-label="Selección" className="selection">
              <span className="grow">
                {plural(selected.size, 'documento seleccionado', 'documentos seleccionados')}
              </span>
              {[...selected.values()].some((d) => d.status === 'failed') && (
                <Button kind="out" size="sm" icon={<RotateCw size={15} />} onClick={reprocess}>
                  Reprocesar fallidos
                </Button>
              )}
              <Button
                kind="dng"
                size="sm"
                icon={<Trash2 size={15} />}
                onClick={() => setDeleting([...selected.values()])}
              >
                Eliminar
              </Button>
              <Button
                kind="ghost"
                size="sm"
                icon={<X size={15} />}
                onClick={() => setSelected(new Map())}
              >
                Quitar selección
              </Button>
            </div>
          )}
          {error && (
            <Callout kind="err" title="No se pudo cargar la lista">
              {error}
            </Callout>
          )}
          {list &&
            !total &&
            (filtered ? (
              <Empty
                icon={<SearchX size={26} />}
                title={q ? `Sin resultados para «${q}»` : 'Ningún documento cumple estos filtros'}
                desc="Prueba con otro texto o quita filtros."
                action={
                  <Button
                    kind="out"
                    size="sm"
                    onClick={() => {
                      setText('')
                      change({ q: '', type: '', status: '' })
                    }}
                  >
                    Borrar filtros
                  </Button>
                }
              />
            ) : (
              <Empty
                icon={<File size={26} />}
                title="Aún no hay documentos"
                desc="Sube un archivo o escanea la carpeta de entrada."
                action={
                  <Button
                    kind="pri"
                    size="sm"
                    icon={<Upload size={16} />}
                    onClick={() => files.current?.click()}
                  >
                    Subir archivos
                  </Button>
                }
              />
            ))}
          {(!list || total > 0) && (
            <>
              <DocTable
                docs={list ? docs : null}
                failed={!!error}
                workspace={ws}
                openId={docId}
                selected={selected}
                progress={now?.docs}
                onPick={pick}
                onOpen={(id) => change({ doc: id })}
                onRead={setReading}
                onReprocess={reprocess}
                onDelete={(doc) => setDeleting([doc])}
              />
              <Pager
                page={page}
                pages={pages}
                first={(page - 1) * Number(rows) + 1}
                shown={docs.length}
                total={total}
                onPage={(next) => change({ page: next > 1 ? String(next) : '' })}
              />
            </>
          )}
        </section>
      </main>

      <DocAside
        doc={open}
        state={open ? 'ok' : !docId ? 'none' : other ? 'missing' : 'loading'}
        pct={open ? now?.docs[open.id] : undefined}
        onClose={() => change({ doc: '' })}
        onText={() => setReading(open)}
        onReprocess={reprocess}
        onDelete={() => open && setDeleting([open])}
      />
      <InsertTextDialog
        open={dialog === 'insert'}
        onClose={() => setDialog(null)}
        onDone={() => {
          refreshPipeline()
          load()
        }}
      />
      <FormatsDialog open={dialog === 'formats'} onClose={() => setDialog(null)} />
      <LogDialog open={dialog === 'log'} onClose={() => setDialog(null)} />
      <TextDialog doc={reading} onClose={() => setReading(null)} />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={
          deleting && deleting.length > 1
            ? `Eliminar ${deleting.length} documentos`
            : 'Eliminar el documento'
        }
        word="borrar"
        action="Eliminar"
        text={
          <>
            Se{' '}
            {deleting && deleting.length > 1 ? (
              'borran los documentos'
            ) : (
              <>
                borra <b>{deleting?.[0]?.file_path || 'el texto'}</b>
              </>
            )}{' '}
            con sus fragmentos, y las entidades y relaciones que solo existían por{' '}
            {deleting && deleting.length > 1 ? 'ellos' : 'él'}. No se puede deshacer.
          </>
        }
        onConfirm={() => remove(deleting || [])}
      />
    </div>
  )
}
