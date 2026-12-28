import { useMemo } from 'react'

/** Red decorativa: documentos (hojas) y entidades (puntos) unidos por líneas finas. */
export function NetworkArt() {
  const w = 760,
    h = 900
  const { docs, ents, edges, route } = useMemo(() => {
    let seed = 7
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
    const pts: [number, number][] = []
    for (let tries = 0; pts.length < 46 && tries < 4000; tries++) {
      const x = 50 + rnd() * (w - 100),
        y = 90 + rnd() * (h - 250)
      if (pts.every(([a, b]) => (x - a) ** 2 + (y - b) ** 2 > 74 ** 2)) pts.push([x, y])
    }
    const docs = pts.filter((_, i) => i % 6 === 0).slice(0, 8)
    const ents = pts.filter((p) => !docs.includes(p))
    const near = (p: [number, number], pool: [number, number][], k: number) =>
      pool
        .filter((q) => q !== p)
        .sort(
          (a, b) =>
            (a[0] - p[0]) ** 2 + (a[1] - p[1]) ** 2 - ((b[0] - p[0]) ** 2 + (b[1] - p[1]) ** 2)
        )
        .slice(0, k)
    const set = new Map<string, [[number, number], [number, number]]>()
    docs.forEach((d) => near(d, ents, 3).forEach((q) => set.set(`${d}|${q}`, [d, q])))
    ents.forEach((e) =>
      near(e, ents, 2).forEach((q) => {
        const k = [e, q].sort().join('|')
        set.set(k, [e, q])
      })
    )
    const route: [number, number][] = [docs[1], ...near(docs[1], ents, 1)]
    for (let i = 0; i < 2; i++) {
      const nx = near(route[route.length - 1], ents, 3).filter((q) => !route.includes(q))
      if (nx[0]) route.push(nx[0])
    }
    return { docs, ents, edges: [...set.values()], route }
  }, [])
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
    >
      {edges.map(([a, b], i) => (
        <line
          key={i}
          x1={a[0]}
          y1={a[1]}
          x2={b[0]}
          y2={b[1]}
          stroke="var(--bg)"
          strokeWidth={1}
          strokeOpacity={0.55}
        />
      ))}
      {route.slice(1).map((b, i) => (
        <line
          key={'r' + i}
          x1={route[i][0]}
          y1={route[i][1]}
          x2={b[0]}
          y2={b[1]}
          stroke="var(--bg)"
          strokeWidth={2.4}
        />
      ))}
      {ents.map(([x, y], i) =>
        i % 4 === 0 ? (
          <circle
            key={'e' + i}
            cx={x}
            cy={y}
            r={3.5 + ((i * 7) % 5) * 1.3 + 1.5}
            fill="var(--fg)"
            stroke="var(--bg)"
            strokeWidth={1.6}
          />
        ) : (
          <circle key={'e' + i} cx={x} cy={y} r={3.5 + ((i * 7) % 5) * 1.3} fill="var(--bg)" />
        )
      )}
      {docs.map(([x, y], i) => (
        <g key={'d' + i} transform={`translate(${x} ${y})`}>
          <path
            d="M-13 -17h19l8 8v26h-27z"
            fill="var(--fg)"
            stroke="var(--bg)"
            strokeWidth={1.8}
            strokeLinejoin="round"
          />
          <path
            d="M6 -17v8h8"
            fill="none"
            stroke="var(--bg)"
            strokeWidth={1.8}
            strokeLinejoin="round"
          />
          <path
            d="M-7 1h14M-7 7h14M-7 13h9"
            stroke="var(--bg)"
            strokeWidth={1.6}
            strokeLinecap="round"
          />
        </g>
      ))}
    </svg>
  )
}
