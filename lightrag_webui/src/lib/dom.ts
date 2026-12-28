/** Al abrirse, un desplegable que se sale por un lado se corre hasta caber en la pantalla. */
export function fitOnScreen(el: HTMLElement | null) {
  if (!el) return
  const { left, right } = el.getBoundingClientRect()
  const edge = document.documentElement.clientWidth - 16
  const dx = left < 16 ? 16 - left : Math.min(0, edge - right)
  if (dx) el.style.translate = `${Math.round(dx)}px 0`
}
