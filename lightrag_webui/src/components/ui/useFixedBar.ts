import { useLayoutEffect, useRef } from 'react'

/** Una barra que se fija abajo al aparecer no puede tapar el campo en el que se está escribiendo. */
export function useFixedBar(fixed: boolean) {
  const bar = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const field = document.activeElement
    if (!fixed || !bar.current || !(field instanceof HTMLElement) || bar.current.contains(field))
      return
    const a = field.getBoundingClientRect()
    const b = bar.current.getBoundingClientRect()
    if (a.bottom < b.top - 8 || a.top > b.bottom || a.right < b.left || a.left > b.right) return
    let box = field.parentElement
    while (
      box &&
      !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))
    )
      box = box.parentElement
    // en el fotograma siguiente: el propio navegador recoloca el cursor al escribir y cancelaría el movimiento
    const move = requestAnimationFrame(() =>
      (box || window).scrollBy({ top: a.bottom + 16 - b.top, behavior: 'smooth' })
    )
    return () => cancelAnimationFrame(move)
  }, [fixed])
  return bar
}
