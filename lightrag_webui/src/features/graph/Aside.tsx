/** Panel derecho del grafo: la entidad o la comunidad elegida, o el resumen de lo que se ve. */
import { Crosshair, GitMerge, Pencil, Trash2, X } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { GraphIcon } from '@/components/GraphIcon'
import { Button, KeyValues } from '@/components/ui'
import { decimal, plural } from '@/lib/format'
import type { Analysis, Community, GraphNode, GraphStats } from '@/lib/types'
import type { Neighbour } from './buildScene'
import { MODULARITY } from './Panels'
import { paragraphs, sources } from './sources'
import { type TypeColor, typeName } from './types'

function Head({
  cap,
  title,
  badges,
  onClose
}: {
  cap: string
  title: string
  badges: ReactNode
  onClose: () => void
}) {
  return (
    <div className="inline between" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
      <div style={{ minWidth: 0 }}>
        <p className="cap" style={{ fontWeight: 500 }}>
          {cap}
        </p>
        <h2 className="aside-title">{title}</h2>
        <div className="inline" style={{ marginTop: 10 }}>
          {badges}
        </div>
      </div>
      <Button kind="ghost" aria-label="Cerrar panel" icon={<X size={18} />} onClick={onClose} />
    </div>
  )
}

/** Los primeros de una lista y el botón para verla entera. Por uno solo no hace falta el botón. */
function useFew<T>(list: T[], shown: number, what: string) {
  const [all, setAll] = useState(false)
  if (list.length <= shown + 1) return [list, null] as const
  const more = (
    <button type="button" className="btn ghost full more" onClick={() => setAll(!all)}>
      {all ? 'Ver menos' : `Ver ${list.length - shown} ${what} más`}
    </button>
  )
  return [all ? list : list.slice(0, shown), more] as const
}

export function EntityAside({
  node,
  community,
  neighbours,
  degree,
  color,
  onClose,
  onPick,
  onCommunity,
  onExpand,
  expanding,
  onEdit,
  onMerge,
  onDelete
}: {
  node: GraphNode
  community?: Community
  neighbours: Neighbour[]
  degree: number
  color: TypeColor
  expanding: boolean
  onClose: () => void
  onPick: (id: string) => void
  onCommunity: (c: Community) => void
  onExpand: () => void
  onEdit: () => void
  onMerge: () => void
  onDelete: () => void
}) {
  const [listed, more] = useFew(neighbours, 4, 'relaciones')
  const type = node.properties.entity_type
  const from = sources(node.properties)
  const text = paragraphs(node.properties.description)
  const hidden = degree - neighbours.length
  return (
    <>
      <Head
        cap="Entidad seleccionada"
        title={node.id}
        onClose={onClose}
        badges={
          <>
            <span className="badge">
              <span className="dot" style={{ background: color(type) }} />
              {typeName(type)}
            </span>
            {community && (
              <button
                type="button"
                className="badge as-btn"
                onClick={() => onCommunity(community)}
                title="Ver la comunidad"
              >
                {community.id} · {community.name}
              </button>
            )}
          </>
        }
      />
      <section>
        <h3 className="h3">Propiedades</h3>
        <KeyValues
          rows={[
            ['Nombre', node.id],
            [
              'Tipo',
              <span className="mono" key="t">
                {String(type || '—')}
              </span>
            ],
            [
              'Relaciones',
              <span className="mono" key="r">
                {degree}
              </span>
            ],
            [
              'Fuente',
              <span className="mono" key="f" title={from.files.join('\n') || undefined}>
                {from.text}
              </span>
            ],
            ...(from.chunks
              ? [
                  [
                    'Fragmentos',
                    <span className="mono" key="c">
                      {from.chunks}
                    </span>
                  ] as [ReactNode, ReactNode]
                ]
              : [])
          ]}
        />
        <div className="desc">
          <div className="inline between">
            <span className="muted" style={{ fontSize: 13 }}>
              Descripción
            </span>
            <Button
              kind="ghost"
              size="sm"
              aria-label="Editar la descripción"
              icon={<Pencil size={16} />}
              onClick={onEdit}
            />
          </div>
          {text.length ? (
            text.map((p, i) => <p key={i}>{p}</p>)
          ) : (
            <p className="muted">Sin descripción.</p>
          )}
        </div>
      </section>
      <section>
        <h3 className="h3" style={{ marginBottom: 8 }}>
          Relaciones ({degree})
        </h3>
        <ul className="rows">
          {listed.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                className="row-btn"
                onClick={() => onPick(r.id)}
                title={r.keywords || undefined}
              >
                <span className="dot" style={{ background: color(r.type) }} aria-hidden="true" />
                <span className="grow name">{r.id}</span>
                <span className="muted meta">{r.keywords.split(',')[0]}</span>
              </button>
            </li>
          ))}
        </ul>
        {more}
        {hidden > 0 && (
          <p className="small muted" style={{ margin: '8px 0 0' }}>
            {hidden === 1 ? 'Otra relación lleva' : `Otras ${hidden} relaciones llevan`} fuera del
            lienzo.
          </p>
        )}
      </section>
      <div className="aside-actions">
        <Button kind="out" icon={<GraphIcon size={16} />} busy={expanding} onClick={onExpand}>
          Expandir vecinos
        </Button>
        <Button kind="out" icon={<Pencil size={16} />} onClick={onEdit}>
          Editar
        </Button>
        <Button kind="out" icon={<GitMerge size={16} />} onClick={onMerge}>
          Fusionar…
        </Button>
        <Button kind="dng" icon={<Trash2 size={16} />} onClick={onDelete}>
          Eliminar
        </Button>
      </div>
    </>
  )
}

export function CommunityAside({
  community,
  members,
  shown,
  near,
  color,
  analysis,
  onClose,
  onPick,
  onCommunity,
  onCenter,
  onBring,
  bringing
}: {
  /** `members`: las cargadas · `shown`: cuántas se dibujan con los filtros de la vista */
  community: Community
  members: { id: string; type: unknown }[]
  shown: number
  near: { community: Community; relations: number }[]
  color: TypeColor
  analysis: Analysis
  onClose: () => void
  onPick: (id: string) => void
  onCommunity: (c: Community) => void
  onCenter: () => void
  onBring: () => void
  bringing: boolean
}) {
  const [listed, more] = useFew(members, 6, 'entidades')
  const away = community.size - members.length
  return (
    <>
      <Head
        cap="Comunidad seleccionada"
        title={`${community.id} · ${community.name}`}
        onClose={onClose}
        badges={<span className="badge">{plural(community.size, 'entidad', 'entidades')}</span>}
      />
      <section>
        <h3 className="h3">Cómo se agrupa</h3>
        <KeyValues
          rows={[
            ['Entidad central', community.name],
            [
              'Relaciones dentro',
              <span className="mono" key="d">
                {community.relations}
              </span>
            ],
            [
              'Relaciones hacia fuera',
              <span className="mono" key="f">
                {community.external}
              </span>
            ],
            [
              'En el lienzo',
              <span className="mono" key="l">
                {shown} de {community.size}
              </span>
            ]
          ]}
        />
      </section>
      <section>
        <h3 className="h3" style={{ marginBottom: 8 }}>
          Entidades, de más a menos central
        </h3>
        <ul className="rows">
          {listed.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                className="row-btn"
                onClick={() => onPick(m.id)}
                title={`${plural(analysis.inside[m.id] || 0, 'relación', 'relaciones')} dentro de la comunidad de ${analysis.degrees[m.id] || 0} en total`}
              >
                <span className="dot" style={{ background: color(m.type) }} aria-hidden="true" />
                <span className="grow name">{m.id}</span>
                <span className="muted meta">{analysis.inside[m.id] || 0} dentro</span>
              </button>
            </li>
          ))}
        </ul>
        {more}
      </section>
      {near.length > 0 && (
        <section>
          <h3 className="h3" style={{ marginBottom: 8 }}>
            Comunidades vecinas
          </h3>
          <ul className="rows">
            {near.slice(0, 4).map((n) => (
              <li key={n.community.id}>
                <button type="button" className="row-btn" onClick={() => onCommunity(n.community)}>
                  <span className="order">{n.community.id}</span>
                  <span className="grow name">{n.community.name}</span>
                  <span className="muted meta">
                    {plural(n.relations, 'relación', 'relaciones')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="aside-actions">
        <Button
          kind="out"
          icon={<Crosshair size={16} />}
          className={away > 0 ? '' : 'wide'}
          onClick={onCenter}
        >
          Centrar
        </Button>
        {away > 0 && (
          <Button
            kind="out"
            icon={<GraphIcon size={16} />}
            busy={bringing}
            title={`Traer al lienzo ${away === 1 ? 'la entidad' : `las ${away} entidades`} de la comunidad que ${away === 1 ? 'falta' : 'faltan'}`}
            onClick={onBring}
          >
            Traer {away} más
          </Button>
        )}
      </div>
    </>
  )
}

export function SummaryAside({
  stats,
  analysis,
  nodes,
  edges,
  note
}: {
  stats: GraphStats | null
  analysis: Analysis | null
  nodes: number
  edges: number
  note: ReactNode
}) {
  const total = stats?.entities ?? nodes
  return (
    <>
      <div>
        <p className="cap" style={{ fontWeight: 500 }}>
          Grafo
        </p>
        <h2 className="aside-title">{plural(total, 'entidad', 'entidades')}</h2>
        <p className="small muted" style={{ margin: '8px 0 0' }}>
          Pulsa una entidad para ver sus propiedades y relaciones, o una comunidad para ver qué la
          une.
        </p>
      </div>
      {note}
      <section>
        <h3 className="h3">Resumen</h3>
        <KeyValues
          rows={[
            [
              'Entidades en el lienzo',
              <span className="mono" key="e">
                {nodes === total ? nodes : `${nodes} de ${total}`}
              </span>
            ],
            [
              'Relaciones en el lienzo',
              <span className="mono" key="r">
                {!stats || edges === stats.relations ? edges : `${edges} de ${stats.relations}`}
              </span>
            ],
            ...(analysis
              ? ([
                  [
                    'Comunidades',
                    <span className="mono" key="c">
                      {analysis.communities.length}
                    </span>
                  ],
                  [
                    <span key="ml" title={MODULARITY}>
                      Modularidad
                    </span>,
                    <span className="mono" key="m" title={MODULARITY}>
                      {decimal(analysis.modularity, 2)}
                    </span>
                  ],
                  [
                    'Entidades sin relaciones',
                    <span className="mono" key="i">
                      {analysis.isolated}
                    </span>
                  ]
                ] as [ReactNode, ReactNode][])
              : [])
          ]}
        />
      </section>
      <p className="small muted" style={{ margin: 0 }}>
        Las comunidades se calculan con todas las relaciones del workspace, no solo con las que se
        ven.
      </p>
    </>
  )
}
