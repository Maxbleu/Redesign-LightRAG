import { type Theme } from '@/lib/store'

/** Los doce colores de siempre, en el mismo orden para cada tema. */
export const PALETTE: Record<Theme, string[]> = {
  dark: [
    '#3B82F6',
    '#D8B4FE',
    '#67E8F9',
    '#F59E0B',
    '#34D399',
    '#F472B6',
    '#A3E635',
    '#FB7185',
    '#60A5FA',
    '#FBBF24',
    '#C084FC',
    '#2DD4BF'
  ],
  light: [
    '#1D4ED8',
    '#9333EA',
    '#0E7490',
    '#B45309',
    '#047857',
    '#BE185D',
    '#4D7C0F',
    '#BE123C',
    '#2563EB',
    '#A16207',
    '#7E22CE',
    '#0F766E'
  ]
}

/** Tipos conocidos: posición en la paleta y nombre en español. El resto se reparte por su nombre. */
const KNOWN = new Map<string, [slot: number, name: string]>([
  ['driver', [0, 'Piloto']],
  ['piloto', [0, 'Piloto']],
  ['constructor', [1, 'Equipo']],
  ['team', [1, 'Equipo']],
  ['equipo', [1, 'Equipo']],
  ['circuit', [2, 'Circuito']],
  ['circuito', [2, 'Circuito']],
  ['person', [0, 'Persona']],
  ['persona', [0, 'Persona']],
  ['organization', [1, 'Organización']],
  ['organizacion', [1, 'Organización']],
  ['company', [1, 'Empresa']],
  ['location', [2, 'Lugar']],
  ['lugar', [2, 'Lugar']],
  ['geo', [2, 'Lugar']],
  ['event', [3, 'Evento']],
  ['evento', [3, 'Evento']],
  ['method', [4, 'Método']],
  ['concept', [5, 'Concepto']],
  ['concepto', [5, 'Concepto']],
  ['naturalobject', [6, 'Objeto natural']],
  ['artifact', [7, 'Artefacto']],
  ['product', [7, 'Producto']],
  ['data', [8, 'Dato']],
  ['content', [9, 'Contenido']],
  ['document', [9, 'Documento']],
  ['category', [10, 'Categoría']],
  ['creature', [11, 'Ser vivo']]
])
/** Sin tipo u «otros»: siempre en gris, para que el color signifique algo. */
const NEUTRAL = new Map([
  ['unknown', 'Sin tipo'],
  ['other', 'Otros'],
  ['otros', 'Otros']
])

/** «Driver», « driver » y «driver» son el mismo tipo. */
export const typeKey = (t: unknown) =>
  String(t ?? '')
    .trim()
    .toLowerCase() || 'unknown'

export function typeName(t: unknown): string {
  const k = typeKey(t)
  const name = NEUTRAL.get(k) ?? KNOWN.get(k)?.[1]
  if (name) return name
  const text = String(t).trim().replace(/[_-]+/g, ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Hash estable (FNV-1a): el mismo texto da siempre el mismo número. */
export const hash = (s: string) => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/**
 * Color de cada tipo, igual en el lienzo, la búsqueda y la consulta.
 * `types` va de más a menos frecuente: con más de doce tipos, los menos usados quedan en gris.
 */
export function typeSlots(types: string[]): Map<string, number> {
  const keys = [...new Set(types.map(typeKey))]
    .filter((k) => !NEUTRAL.has(k))
    .slice(0, PALETTE.dark.length)
  const slots = new Map<string, number>()
  const taken = new Set<number>()
  const place = (k: string, from: number) => {
    let i = from
    while (taken.has(i)) i = (i + 1) % PALETTE.dark.length
    taken.add(i)
    slots.set(k, i)
  }
  const present = new Set(keys)
  KNOWN.forEach(([slot], k) => {
    if (present.has(k)) place(k, slot)
  })
  keys
    .filter((k) => !KNOWN.has(k))
    .sort()
    .forEach((k) => place(k, hash(k) % PALETTE.dark.length))
  return slots
}

export type TypeColor = (type: unknown) => string
export function typeColor(
  slots: Map<string, number>,
  theme: Theme,
  neutral = 'var(--mfg)'
): TypeColor {
  return (t) => {
    const i = slots.get(typeKey(t))
    return i === undefined ? neutral : PALETTE[theme][i]
  }
}
