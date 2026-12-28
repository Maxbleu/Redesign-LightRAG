import type { ComponentType } from 'react'

/** Monta un diálogo solo mientras está abierto: así su formulario empieza limpio cada vez. */
export function whileOpen<P extends { open: boolean }>(Body: ComponentType<P>) {
  return function WhileOpen(props: P) {
    return props.open ? <Body {...props} /> : null
  }
}
