import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

export function Card({
  title,
  desc,
  actions,
  children,
  className = '',
  p16
}: {
  title?: ReactNode
  desc?: ReactNode
  actions?: ReactNode
  children?: ReactNode
  className?: string
  p16?: boolean
}) {
  return (
    <section className={`card ${p16 ? 'p16' : ''} ${className}`}>
      {(title || actions) && (
        <header className="inline between" style={{ alignItems: 'flex-start' }}>
          <div className="grow">
            {title && <h2 className="h2">{title}</h2>}
            {desc && (
              <p className="small muted" style={{ margin: '4px 0 0' }}>
                {desc}
              </p>
            )}
          </div>
          {actions && <div className="inline">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  )
}

/** Tarjeta que lleva a otra pantalla o abre un diálogo: por dónde empezar. */
export function Action({
  to,
  onClick,
  icon,
  title,
  primary,
  children
}: {
  to?: string
  onClick?: () => void
  icon: ReactNode
  title: string
  primary?: boolean
  children: ReactNode
}) {
  const inner = (
    <>
      {icon}
      <b>{title}</b>
      <span className="small">{children}</span>
    </>
  )
  const className = `action ${primary ? 'pri' : ''}`
  return to ? (
    <Link to={to} className={className}>
      {inner}
    </Link>
  ) : (
    <button type="button" className={className} onClick={onClick}>
      {inner}
    </button>
  )
}

export function TitleRow({
  title,
  sub,
  actions
}: {
  title: ReactNode
  sub?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="title-row">
      <div className="t">
        <h1 className="h1">{title}</h1>
        {sub && <p className="sub">{sub}</p>}
      </div>
      {actions && <div className="inline">{actions}</div>}
    </div>
  )
}
