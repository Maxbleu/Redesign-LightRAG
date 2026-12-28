/** Dibujo pequeño de una traza: las entidades recuperadas con más relaciones entre sí. */
import { useMemo } from 'react'
import { type Trace } from './state'
import { outside, relationKey, ring } from './trace'
import { type TypeColor } from './types'

const W = 330
const H = 200

export function MiniTrace({
  trace,
  typeOf,
  color
}: {
  trace: Trace
  typeOf: (id: string) => unknown
  color: TypeColor
}) {
  const { names, links } = useMemo(() => ring(trace), [trace])
  const at = new Map(
    names.map((n, i) => {
      const a = (i / names.length) * Math.PI * 2 - Math.PI / 2
      return [
        n,
        names.length === 1
          ? { x: W / 2, y: H / 2 }
          : { x: W / 2 + Math.cos(a) * 96, y: H / 2 + Math.sin(a) * 54 }
      ]
    })
  )
  const note = outside(trace, names.length, links.length)
  const count = new Map<string, number>()
  links.flat().forEach((n) => count.set(n, (count.get(n) || 0) + 1))
  return (
    <>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Traza de la consulta: ${names.join(', ')}`}
        style={{ width: '100%', height: 'auto', display: 'block' }}
      >
        {links.map(([a, b]) => (
          <line
            key={relationKey(a, b)}
            x1={at.get(a)!.x}
            y1={at.get(a)!.y}
            x2={at.get(b)!.x}
            y2={at.get(b)!.y}
            stroke="var(--hi)"
            strokeWidth={2.4}
          />
        ))}
        {names.map((n) => {
          const p = at.get(n)!
          const r = 8 + 1.6 * Math.sqrt(count.get(n) || 0)
          return (
            <g key={n}>
              <title>{n}</title>
              <circle
                cx={p.x}
                cy={p.y}
                r={r}
                fill={color(typeOf(n))}
                stroke="var(--hi)"
                strokeWidth={2.6}
              />
              <text
                x={p.x}
                y={p.y < H / 2 - 4 ? p.y - r - 8 : p.y + r + 17}
                textAnchor="middle"
                fontSize={12.5}
                fontWeight={600}
                fill="var(--fg)"
                stroke="var(--bg)"
                strokeWidth={3.5}
                paintOrder="stroke"
              >
                {n.length > 18 ? `${n.slice(0, 17)}…` : n}
              </text>
            </g>
          )
        })}
      </svg>
      {note && (
        <p className="small muted" style={{ margin: 0, textAlign: 'center' }}>
          {note}
        </p>
      )}
    </>
  )
}
