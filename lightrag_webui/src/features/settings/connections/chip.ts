import type { ChipKind } from '@/components/ui'

/** Estado de una conexión según el servidor → etiqueta que se enseña. Sin texto, el habitual de la etiqueta. */
const CHIPS: Record<string, [ChipKind, string?]> = {
  ok: ['ok'],
  error: ['err'],
  inherit: ['inh'],
  configured: ['none', 'Sin probar']
}

export const chipOf = (state: string) => CHIPS[state] ?? ['none']
