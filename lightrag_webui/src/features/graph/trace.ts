/** Cuentas sobre lo que recupera una consulta. */

type Retrieved = { entities: string[]; relations: [string, string][] }

/** Las relaciones no tienen dirección: la misma clave para los dos sentidos. */
export const relationKey = (a: string, b: string) => (a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`)

/** Quién se dibuja y en qué orden alrededor del óvalo: cada entidad, al lado de otra con la que se relaciona. */
export function ring(trace: Retrieved, most = 6): { names: string[]; links: [string, string][] } {
  const inside = new Set(trace.entities)
  const links = new Map<string, [string, string]>()
  trace.relations.forEach(([a, b]) => {
    if (a !== b && inside.has(a) && inside.has(b)) links.set(relationKey(a, b), [a, b])
  })
  const near = new Map<string, Set<string>>(trace.entities.map((n) => [n, new Set()]))
  links.forEach(([a, b]) => {
    near.get(a)!.add(b)
    near.get(b)!.add(a)
  })
  // LightRAG las devuelve por relevancia: a igualdad de relaciones, se queda la primera
  const chosen = new Set(
    [...near]
      .sort((a, b) => b[1].size - a[1].size)
      .slice(0, most)
      .map(([n]) => n)
  )
  const waiting = trace.entities.filter((n) => chosen.has(n))
  const names: string[] = []
  while (waiting.length) {
    const last = names[names.length - 1]
    const next = Math.max(
      0,
      waiting.findIndex((n) => near.get(last)?.has(n))
    )
    names.push(...waiting.splice(next, 1))
  }
  return { names, links: [...links.values()].filter(([a, b]) => chosen.has(a) && chosen.has(b)) }
}

/** Lo que el dibujo deja fuera, para que cuadre con las pestañas de al lado. */
export function outside(trace: Retrieved, names: number, links: number): string {
  const all = new Set(trace.relations.map(([a, b]) => relationKey(a, b))).size
  const some =
    trace.entities.length > names
      ? `Las ${names} más relacionadas de ${trace.entities.length} entidades. `
      : ''
  if (links >= all) return some.trim()
  return `${some}${links ? `${links} de ${all} relaciones ${links === 1 ? 'queda' : 'quedan'}` : all === 1 ? 'La relación no queda' : `Ninguna de las ${all} relaciones queda`} entre ellas.`
}
