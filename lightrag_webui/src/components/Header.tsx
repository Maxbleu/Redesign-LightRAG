import { type KeyboardEvent, useRef } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Activity, CircleDashed, Code, File, Loader2, MessageCircle, Settings } from 'lucide-react'
import { ingest, usePipelinePolling } from '@/lib/pipeline'
import { useApp } from '@/lib/store'
import type { SetupStatus } from '@/lib/types'
import { GraphIcon } from './GraphIcon'
import { Logo } from './Logo'
import { SearchBox } from './SearchBox'
import { ThemeButton } from './ThemeButton'
import { WorkspaceMenu } from './WorkspaceMenu'

const NAV = [
  { to: '/documentos', label: 'Documentos', icon: <File size={16} /> },
  { to: '/', label: 'Grafo', icon: <GraphIcon size={16} /> },
  { to: '/consulta', label: 'Consulta', icon: <MessageCircle size={16} /> }
]

function Nav() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const refs = useRef<(HTMLAnchorElement | null)[]>([])
  const current = NAV.findIndex((n) =>
    n.to === '/' ? pathname === '/' : pathname.startsWith(n.to)
  )
  const go = (i: number) => {
    const idx = (i + NAV.length) % NAV.length
    navigate(NAV[idx].to)
    requestAnimationFrame(() => refs.current[idx]?.focus())
  }
  const onKey = (e: KeyboardEvent, i: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      go(i + 1)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      go(i - 1)
    } else if (e.key === 'Home') {
      e.preventDefault()
      go(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      go(NAV.length - 1)
    }
  }
  return (
    <nav className="hn" aria-label="Secciones">
      {NAV.map((n, i) => (
        <Link
          key={n.to}
          to={n.to}
          ref={(el) => {
            refs.current[i] = el
          }}
          aria-current={i === current ? 'page' : undefined}
          onKeyDown={(e) => onKey(e, i)}
        >
          {n.icon}
          {n.label}
        </Link>
      ))}
    </nav>
  )
}

/** Lo que hace el pipeline ahora mismo; lleva a Estado. */
function PipelineButton({ setup }: { setup: SetupStatus | null }) {
  usePipelinePolling()
  const now = ingest(useApp((s) => s.pipeline))
  const label = now
    ? `Procesando ${now.pct} %`
    : setup?.needs_setup
      ? 'Pipeline sin configurar'
      : 'Pipeline en reposo'
  if (!now) {
    const Icon = setup?.needs_setup ? CircleDashed : Activity
    return (
      <Link
        to="/estado"
        className="hbtn"
        aria-label={`${label}. Ver estado del sistema`}
        title={label}
      >
        <Icon size={18} />
      </Link>
    )
  }
  return (
    <Link
      to="/estado"
      aria-label={`${label}. Ver estado del sistema`}
      className="btn out"
      style={{
        color: 'var(--hit)',
        borderColor: 'var(--bd)',
        background: 'var(--pa)',
        padding: '0 10px',
        gap: 6
      }}
    >
      <Loader2 size={16} className="spin" />
      <span>
        <span className="ov-lg">Procesando </span>
        {now.pct} %
      </span>
    </Link>
  )
}

export function Header({
  minimal = false,
  setup
}: {
  minimal?: boolean
  setup: SetupStatus | null
}) {
  const { pathname } = useLocation()
  if (minimal)
    return (
      <header className="gr-header minimal">
        <Logo />
        <ThemeButton />
      </header>
    )
  return (
    <header className="gr-header">
      <div className="hs">
        <Logo />
        <SearchBox />
      </div>
      <Nav />
      <div className="hs right">
        <PipelineButton setup={setup} />
        <WorkspaceMenu />
        <Link
          to="/api"
          className="hbtn"
          aria-label="API"
          title="API"
          aria-current={pathname.startsWith('/api') ? 'page' : undefined}
        >
          <Code size={18} />
        </Link>
        <ThemeButton />
        <Link
          to="/ajustes/conexiones"
          className="hbtn"
          aria-label="Ajustes"
          title="Ajustes"
          aria-current={pathname.startsWith('/ajustes') ? 'page' : undefined}
        >
          <Settings size={18} />
        </Link>
      </div>
    </header>
  )
}
