/** Nombres que podrían ser la misma entidad: «L. Hamilton», «Hamilton» y «Lewis Hamilton». */
const words = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)

const bigrams = (s: string) => {
  const m = new Map<string, number>()
  for (let i = 0; i < s.length - 1; i++) {
    const g = s.slice(i, i + 2)
    m.set(g, (m.get(g) || 0) + 1)
  }
  return m
}

function dice(a: string, b: string) {
  if (a === b) return 1
  const A = bigrams(a)
  const B = bigrams(b)
  let both = 0
  A.forEach((n, g) => {
    both += Math.min(n, B.get(g) || 0)
  })
  const total = Math.max(0, a.length - 1) + Math.max(0, b.length - 1)
  return total ? (2 * both) / total : 0
}

/** De 0 (nada que ver) a 1 (el mismo nombre escrito de otra forma). */
export function similarity(a: string, b: string): number {
  const A = words(a)
  const B = words(b)
  if (!A.length || !B.length) return 0
  if (A.join(' ') === B.join(' ')) return 1
  // «Gran Premio 2012» y «Gran Premio 2013» se parecen mucho y no son lo mismo
  const numbers = (list: string[]) =>
    list
      .filter((w) => /^\d+$/.test(w))
      .sort()
      .join(' ')
  if (numbers(A) !== numbers(B)) return 0
  const [few, many] = A.length <= B.length ? [A, B] : [B, A]
  const left = [...many]
  let whole = 0
  const matched = few.every((w) => {
    // «l» o «univ» valen por la palabra que abrevian, pero al menos una tiene que coincidir entera
    const i = left.findIndex((x) => x === w || x.startsWith(w) || w.startsWith(x))
    if (i < 0) return false
    if (left[i] === w && w.length > 2) whole++
    left.splice(i, 1)
    return true
  })
  if (matched && whole > 0) return 0.75 + 0.2 * (few.length / many.length)
  return dice(A.join(' '), B.join(' ')) * 0.95
}

export function similarNames(
  name: string,
  others: Iterable<string>,
  limit = 6,
  min = 0.72
): string[] {
  const out: [string, number][] = []
  for (const o of others) {
    if (o === name) continue
    const s = similarity(name, o)
    if (s >= min) out.push([o, s])
  }
  return out
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([n]) => n)
}
