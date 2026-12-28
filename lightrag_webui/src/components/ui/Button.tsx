import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Loader2 } from 'lucide-react'

/** pri: la acción principal · out: con borde · sec: secundaria · ghost: sin fondo · dng: borra o para algo */
type ButtonKind = 'pri' | 'out' | 'ghost' | 'sec' | 'dng'
type ButtonSize = 'md' | 'sm' | 's34' | 'xs'

export function Button({
  kind = 'sec',
  size = 'md',
  icon,
  children,
  className = '',
  busy,
  ...rest
}: {
  kind?: ButtonKind
  size?: ButtonSize
  icon?: ReactNode
  busy?: boolean
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  const cls = ['btn', kind, size !== 'md' ? size : '', !children ? 'icon' : '', className]
    .filter(Boolean)
    .join(' ')
  return (
    <button type="button" className={cls} disabled={busy || rest.disabled} {...rest}>
      {busy ? <Loader2 size={16} className="spin" /> : icon}
      {children}
    </button>
  )
}
