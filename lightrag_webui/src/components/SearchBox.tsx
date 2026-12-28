/** Búsqueda global de la cabecera: entidades, relaciones, documentos y fragmentos, por palabras o por significado. */
import { File, List, Loader2, Search, SearchX } from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAnalysis, useTune, useTypes } from '@/features/graph/state'
import { typeName } from '@/features/graph/types'
import { api } from '@/lib/api'
import { errText } from '@/lib/errors'
import { plural } from '@/lib/format'
import { useApp } from '@/lib/store'
import type { SearchMode, SearchResult, SearchScope, Workspace } from '@/lib/types'
import { GraphIcon } from './GraphIcon'
import { Button, Segmented, SelectInput, TextInput } from './ui'

const SCOPES: { v: SearchScope; l: string }[] = [
  { v: 'all', l: 'Todo' },
  { v: 'entities', l: 'Entidades' },
  { v: 'relations', l: 'Relaciones' },
  { v: 'documents', l: 'Documentos' },
  { v: 'chunks', l: 'Fragmentos' }
]
const DOC_STATUS: Record<string, string> = {
  processed: 'Procesado',
  pending: 'Pendiente',
  failed: 'Fallido',
  processing: 'Procesando',
  parsing: 'Procesando',
  analyzing: 'Procesando',
  preprocessed: 'Procesando',
  deleting: 'Borrando'
}
/** El atajo es el mismo en todos los equipos, pero la tecla no se llama igual. */
const SHORTCUT = /Mac|iPhone|iPad/.test(navigator.platform || '') ? '⌘K' : 'Ctrl K'
const FEW = 3
const MANY = 50
const NO_FILTERS = { where: '', type: '', group: '' }

type Item = {
  key: string
  href: string
  icon: ReactNode
  title: string
  meta: string
  similar: boolean
}

export function SearchBox() {
  const { searchOpen, setSearchOpen, workspace, setWorkspace } = useApp()
  const [q, setQ] = useState('')
  const [scope, setScope] = useState<SearchScope>('all')
  const [mode, setMode] = useState<SearchMode>('hybrid')
  // los filtros se eligen en un workspace: con otro abierto dejan de valer
  const [picked, setPicked] = useState({ ...NO_FILTERS, from: workspace })
  const { where, type, group } = picked.from === workspace ? picked : NO_FILTERS
  const filter = (part: Partial<typeof NO_FILTERS>) =>
    setPicked({ where, type, group, ...part, from: workspace })
  const [allOf, setAllOf] = useState('')
  const [cursor, setCursor] = useState({ of: '', at: 0 })
  const [answer, setAnswer] = useState<{
    of: string
    res: SearchResult | null
    error?: string
    done: boolean
  } | null>(null)
  const [spaces, setSpaces] = useState<Workspace[]>([])
  const wrap = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const { analysis, byEntity } = useAnalysis(searchOpen)
  const { resolution } = useTune()
  const { stats } = useTypes()
  const ws = where || workspace
  const elsewhere = ws !== workspace

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen(true)
        input.current?.focus()
        input.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setSearchOpen])
  useEffect(() => {
    if (!searchOpen) return
    api
      .workspaces()
      .then((r) => setSpaces(r.workspaces))
      .catch(() => undefined)
    const onDoc = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setSearchOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [searchOpen, setSearchOpen])

  // cada búsqueda empieza por arriba y con los primeros resultados
  const text = q.trim()
  const asked = [text, scope, mode, ws, type, group].join('\n')
  const active = cursor.of === asked ? cursor.at : 0
  const all = allOf === asked
  const current = [asked, all, group && resolution].join('\n')
  const mine = answer?.of === current ? answer : null
  const res = (text && answer?.res) || null
  const error = mine?.error
  const loading = !!text && !mine?.done
  useEffect(() => {
    if (!text) return
    let alive = true
    const options = {
      scope,
      limit: all ? MANY : FEW,
      workspace: ws,
      entity_type: type || undefined,
      community: group ? Number(group) : undefined,
      resolution: group ? resolution : undefined
    }
    const run = (m: SearchMode, last: boolean) =>
      api
        .search(text, { ...options, mode: m })
        .then((r) => {
          if (alive)
            setAnswer((a) =>
              a?.of === current && a.done ? a : { of: current, res: r, done: last }
            )
        })
        .catch((e) => {
          if (alive && last) setAnswer({ of: current, res: null, error: errText(e), done: true })
        })
    // lo exacto llega al momento; lo parecido espera a que se deje de escribir, porque llama al modelo de embeddings
    const quick =
      mode !== 'semantic' ? setTimeout(() => run('exact', mode === 'exact'), 150) : undefined
    const slow =
      mode !== 'exact'
        ? setTimeout(() => run(text.length > 2 ? mode : 'exact', true), 480)
        : undefined
    return () => {
      alive = false
      clearTimeout(quick)
      clearTimeout(slow)
    }
  }, [text, scope, mode, ws, type, group, all, resolution, current])

  const sections: { title: string; list: Item[] }[] = useMemo(() => {
    if (!res) return []
    const to = (path: string) => path
    const community = (id: string) => {
      const c = elsewhere ? undefined : byEntity.get(id)
      return c ? `comunidad ${c.id}` : ''
    }
    const join = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' · ')
    return [
      {
        title: 'Entidades',
        list: res.entities.map((e): Item => ({
          key: `e${e.id}`,
          href: to(`/?focus=${encodeURIComponent(e.id)}`),
          icon: <GraphIcon size={16} />,
          title: e.id,
          similar: e.match === 'similar',
          meta: join(typeName(e.type), plural(e.degree, 'relación', 'relaciones'), community(e.id))
        }))
      },
      {
        title: 'Relaciones',
        list: res.relations.map((r): Item => ({
          key: `r${r.src_id}\n${r.tgt_id}`,
          href: to(`/?focus=${encodeURIComponent(r.src_id)}&to=${encodeURIComponent(r.tgt_id)}`),
          icon: <Link2 />,
          title: `${r.src_id} — ${r.tgt_id}`,
          similar: r.match === 'similar',
          meta: (r.keywords || '').split(',')[0]
        }))
      },
      {
        title: 'Documentos',
        list: res.documents.map((d): Item => ({
          key: `d${d.id}`,
          href: to(`/documentos?doc=${encodeURIComponent(d.id)}`),
          icon: <File size={16} />,
          title: d.file_path || d.id,
          similar: d.match === 'similar',
          meta: join(
            DOC_STATUS[d.status || ''] || d.status,
            !!d.chunks_count && plural(d.chunks_count, 'fragmento', 'fragmentos')
          )
        }))
      },
      {
        title: 'Fragmentos',
        list: res.chunks.map((c): Item => ({
          key: `c${c.id}`,
          href: to(`/documentos?doc=${encodeURIComponent(c.full_doc_id || '')}`),
          icon: <List size={16} />,
          title: `…${(c.snippet || '').replace(/\s+/g, ' ').trim()}…`,
          similar: c.match === 'similar',
          meta:
            c.chunk_order_index !== undefined && c.chunk_order_index !== null
              ? `fragmento ${c.chunk_order_index + 1}`
              : ''
        }))
      }
    ].filter((s) => s.list.length)
  }, [res, byEntity, elsewhere])
  const flat = useMemo(() => sections.flatMap((s) => s.list), [sections])
  const total = scope === 'all' ? (res?.counts.all ?? 0) : (res?.counts[scope] ?? 0)
  const filtered = !!(type || group || elsewhere)

  const open = (href: string) => {
    // el resultado puede ser de otro workspace: primero se cambia a él
    if (elsewhere) setWorkspace(ws)
    setSearchOpen(false)
    input.current?.blur()
    navigate(href)
  }
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setSearchOpen(false)
      input.current?.blur()
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setCursor({ of: asked, at: Math.min(active + 1, flat.length - 1) })
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setCursor({ of: asked, at: Math.max(active - 1, 0) })
    } else if (e.key === 'Enter' && flat[active]) {
      e.preventDefault()
      open(flat[active].href)
    } else if (e.key === 'Tab' && searchOpen && text) {
      e.preventDefault()
      const at = SCOPES.findIndex((s) => s.v === scope)
      setScope(SCOPES[(at + (e.shiftKey ? SCOPES.length - 1 : 1)) % SCOPES.length].v)
    }
  }
  useEffect(() => {
    list.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [active])

  let index = -1
  return (
    <div ref={wrap} className="gr-search">
      <label htmlFor="gr-search" className="sr">
        Buscar en todo
      </label>
      <span className="ic">
        <Search size={16} />
      </span>
      <input
        id="gr-search"
        ref={input}
        type="search"
        value={q}
        autoComplete="off"
        role="combobox"
        aria-expanded={searchOpen}
        aria-controls="gr-pop"
        className={searchOpen ? 'open' : ''}
        onFocus={() => setSearchOpen(true)}
        onChange={(e) => {
          setQ(e.target.value)
          setSearchOpen(true)
        }}
        onKeyDown={onKey}
      />
      <span className="kbdk" aria-hidden="true">
        {SHORTCUT}
      </span>
      {searchOpen && (
        <div
          id="gr-pop"
          className="gr-pop"
          role="dialog"
          aria-label="Búsqueda global: opciones y resultados"
        >
          <section className="stack g8">
            <p className="cap">Ámbito</p>
            <div className="inline" role="group" aria-label="Ámbito">
              {SCOPES.map((s) => (
                <button
                  key={s.v}
                  type="button"
                  aria-pressed={scope === s.v}
                  className="chip scope"
                  onClick={() => setScope(s.v)}
                >
                  {s.l}
                  {res && (s.v === 'all' || s.v in res.counts) && (
                    <span className="muted">{res.counts[s.v]}</span>
                  )}
                </button>
              ))}
            </div>
          </section>
          <section className="stack g8">
            <p className="cap">Filtros</p>
            <div className="search-filters">
              <div className="field">
                <span className="lbl">Modo</span>
                <Segmented
                  label="Modo"
                  value={mode}
                  onChange={setMode}
                  items={[
                    { value: 'exact', label: 'Exacta' },
                    { value: 'semantic', label: 'Semántica' },
                    { value: 'hybrid', label: 'Híbrida' }
                  ]}
                />
              </div>
              {spaces.length > 1 && (
                <SelectInput
                  label="Workspace"
                  value={ws}
                  onChange={(v) => filter({ where: v === workspace ? '' : v, type: '', group: '' })}
                  options={spaces.map((w) => w.id)}
                />
              )}
              <SelectInput
                label="Tipo de entidad"
                value={type}
                onChange={(v) => filter({ type: v })}
                disabled={elsewhere}
                options={[
                  { value: '', label: 'Todos' },
                  ...(stats?.types || []).map((t) => ({ value: t.type, label: typeName(t.type) }))
                ]}
              />
              <SelectInput
                label="Comunidad"
                className="full"
                value={group}
                onChange={(v) => filter({ group: v })}
                disabled={elsewhere}
                options={[
                  { value: '', label: 'Todas' },
                  ...(analysis?.communities || []).map((c) => ({
                    value: String(c.id),
                    label: `${c.id} · ${c.name}`
                  }))
                ]}
              />
            </div>
            {(type || group) && (
              <p className="hint" style={{ margin: 0 }}>
                Con tipo o comunidad solo se buscan entidades y las relaciones que las tocan.
              </p>
            )}
          </section>
          <SubgraphForm
            most={stats?.max_nodes}
            onApply={(href) => {
              setSearchOpen(false)
              navigate(href)
            }}
          />

          {res?.semantic_error && (
            <p className="small danger" style={{ margin: 0 }}>
              La búsqueda por significado no responde ({res.semantic_error}). Estas son las
              coincidencias exactas.
            </p>
          )}
          {error && (
            <p className="small danger" role="alert" style={{ margin: 0 }}>
              No se pudo buscar: {error}
            </p>
          )}
          {text && loading && !res && (
            <p className="small muted inline" style={{ margin: 0 }}>
              <Loader2 size={14} className="spin" />
              Buscando…
            </p>
          )}
          {text && res && !flat.length && !loading && (
            <div className="empty">
              <SearchX size={22} className="muted" />
              <b>Sin resultados para «{text}»</b>
              <span className="small muted">
                Prueba con otro texto{filtered ? ' o quita filtros' : ''}.
              </span>
              {filtered && (
                <Button kind="out" size="sm" onClick={() => filter(NO_FILTERS)}>
                  Borrar filtros
                </Button>
              )}
            </div>
          )}
          <div ref={list} className="stack">
            {sections.map((s) => (
              <section key={s.title} className="stack g8">
                <h3 className="cap">{s.title}</h3>
                <ul className="results">
                  {s.list.map((it) => {
                    index += 1
                    const on = index === active
                    return (
                      <li key={it.key}>
                        <a
                          href={`#${it.href}`}
                          onClick={(e) => {
                            e.preventDefault()
                            open(it.href)
                          }}
                          aria-current={on ? 'true' : undefined}
                        >
                          <span className="muted" style={{ display: 'flex' }}>
                            {it.icon}
                          </span>
                          <span className="t">{it.title}</span>
                          {(it.meta || it.similar) && (
                            <span className="muted m">
                              {[it.meta, it.similar && 'parecida'].filter(Boolean).join(' · ')}
                            </span>
                          )}
                        </a>
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))}
          </div>
          <div className="inline between pop-foot">
            <span className="muted">↑↓ navegar · ↵ abrir · Tab cambiar ámbito · Esc cerrar</span>
            {total > flat.length && !all && (
              <button type="button" className="link" onClick={() => setAllOf(asked)}>
                Ver los {total} resultados
              </button>
            )}
            {all && total > flat.length && (
              <span className="muted">
                Se ven los {flat.length} primeros de {total}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/** Una relación no tiene dirección: dos puntos unidos, sin flecha. */
function Link2() {
  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      aria-hidden="true"
    >
      <circle cx="5.5" cy="12" r="2.5" />
      <circle cx="18.5" cy="12" r="2.5" />
      <path d="M8 12h8" />
    </svg>
  )
}

const ALL = '*'

/** Qué parte del grafo se dibuja: todo, o lo que hay a unos saltos de una entidad. */
function SubgraphForm({ most, onApply }: { most?: number; onApply: (href: string) => void }) {
  const [label, setLabel] = useState('')
  const [depth, setDepth] = useState('3')
  const [max, setMax] = useState('1000')
  const [names, setNames] = useState<string[]>([])
  const everything = !label.trim() || label.trim() === ALL
  useEffect(() => {
    if (everything) return
    const t = setTimeout(
      () =>
        api
          .search(label.trim(), { scope: 'entities', limit: 8 })
          .then((r) => setNames(r.entities.map((e) => e.id)))
          .catch(() => setNames([])),
      200
    )
    return () => clearTimeout(t)
  }, [label, everything])
  const apply = () => {
    const p = new URLSearchParams()
    if (!everything) {
      p.set('label', label.trim())
      p.set('depth', depth || '3')
    }
    if (max && max !== '1000') p.set('max', max)
    onApply(`/${p.size ? `?${p}` : ''}`)
  }
  const digits = (v: string) => v.replace(/\D/g, '').slice(0, 6)
  return (
    <section className="stack g8">
      <p className="cap">Subgrafo para el lienzo</p>
      <form
        className="subgraph"
        onSubmit={(e) => {
          e.preventDefault()
          apply()
        }}
      >
        <TextInput
          label="Entidad de partida"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Todo el grafo"
          list="gr-names"
          autoComplete="off"
        />
        <datalist id="gr-names">
          {!everything && names.map((n) => <option key={n} value={n} />)}
        </datalist>
        <TextInput
          label="Profundidad"
          value={everything ? '—' : depth}
          disabled={everything}
          title={
            everything
              ? 'Los saltos se cuentan desde una entidad de partida'
              : 'Saltos desde la entidad de partida'
          }
          onChange={(e) => setDepth(digits(e.target.value).slice(0, 2))}
          mono
          inputMode="numeric"
        />
        <TextInput
          label="Máx. nodos"
          value={max}
          onChange={(e) => setMax(digits(e.target.value))}
          mono
          inputMode="numeric"
          title={most ? `El servidor da como mucho ${most} por vista` : undefined}
        />
        <Button kind="pri" type="submit" icon={<GraphIcon size={16} />}>
          Aplicar al grafo
        </Button>
      </form>
      {most && Number(max) > most ? (
        <p className="hint" style={{ margin: 0 }}>
          El servidor da como mucho {most} nodos por vista (MAX_GRAPH_NODES).
        </p>
      ) : null}
    </section>
  )
}
