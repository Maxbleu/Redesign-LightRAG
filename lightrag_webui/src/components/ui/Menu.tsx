import { type ButtonHTMLAttributes, type ReactNode, useEffect, useRef, useState } from 'react'
import { fitOnScreen } from '@/lib/dom'

/** Botón que abre un menú de acciones. Se cierra al elegir, al pulsar fuera o con Escape. */
export function Menu({
  button,
  children,
  width = 260
}: {
  button: (props: {
    'aria-haspopup': 'menu'
    'aria-expanded': boolean
    onClick: () => void
  }) => ReactNode
  children: ReactNode
  width?: number
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const items = () => [
      ...(ref.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)') || [])
    ]
    items()[0]?.focus()
    const outside = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
      if (e.key === 'Escape') {
        setOpen(false)
        ref.current?.querySelector<HTMLElement>('[aria-haspopup]')?.focus()
      }
      if (!step) return
      e.preventDefault()
      const all = items()
      all[
        (all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length
      ]?.focus()
    }
    document.addEventListener('mousedown', outside)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', outside)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <div ref={ref} className="menu">
      {button({ 'aria-haspopup': 'menu', 'aria-expanded': open, onClick: () => setOpen(!open) })}
      {open && (
        <div
          ref={fitOnScreen}
          className="gr-popover"
          role="menu"
          style={{ width }}
          onClick={() => setOpen(false)}
        >
          {children}
        </div>
      )}
    </div>
  )
}

export function MenuItem({
  icon,
  children,
  ...rest
}: { icon?: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" role="menuitem" className="menu-item" {...rest}>
      {icon}
      {children}
    </button>
  )
}
