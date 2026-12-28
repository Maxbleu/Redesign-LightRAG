import { Cpu, File, Folder, LogOut, Plug } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Navigate, NavLink, Route, Routes } from 'react-router-dom'
import { Segmented } from '@/components/ui'
import { ChunkingPage } from '@/features/settings/Chunking'
import { ConnectionsPage } from '@/features/settings/Connections'
import { EmbeddingsPage } from '@/features/settings/Embeddings'
import type { PageProps } from '@/features/settings/form'
import { WorkspacesPage } from '@/features/settings/Workspaces'
import { api } from '@/lib/api'
import { signOut } from '@/lib/auth'
import { tab } from '@/lib/storage'
import { useApp } from '@/lib/store'
import type { SetupStatus } from '@/lib/types'

const SECTIONS = [
  { to: 'conexiones', label: 'Conexiones', icon: <Plug size={16} /> },
  { to: 'embeddings', label: 'Embeddings', icon: <Cpu size={16} /> },
  { to: 'fragmentacion', label: 'Fragmentación', rest: ' y extracción', icon: <File size={16} /> },
  { to: 'workspaces', label: 'Workspaces', rest: ' y almacenamiento', icon: <Folder size={16} /> }
]
const SCOPE = 'GR-SETTINGS-SCOPE'
type Scope = 'global' | 'ws'

export default function SettingsPage() {
  const active = useApp((s) => s.workspace)
  const epoch = useApp((s) => s.epoch)
  const [setup, setSetup] = useState<SetupStatus | null>(null)
  const [scope, setScope] = useState<Scope>(() => (tab.get(SCOPE) === 'ws' ? 'ws' : 'global'))
  const choose = (v: Scope) => {
    setScope(v)
    tab.set(SCOPE, v)
  }
  useEffect(() => {
    api
      .setup()
      .then(setSetup)
      .catch(() => setSetup(null))
  }, [epoch])
  const ws = active || setup?.default_workspace || ''
  const props: PageProps = {
    ws,
    setup,
    scopeKey: scope === 'global' || !ws ? '_global' : ws,
    scope: (
      <Segmented<Scope>
        label="Dónde se guardan los cambios"
        value={scope}
        onChange={choose}
        items={[
          { value: 'global', label: 'Todos los workspaces' },
          { value: 'ws', label: `Solo ${ws || '…'}` }
        ]}
      />
    )
  }
  return (
    <div className="gr-body">
      <nav className="gr-subnav" aria-label="Secciones de ajustes">
        {SECTIONS.map((s) => (
          <NavLink key={s.to} to={`/ajustes/${s.to}`}>
            {s.icon}
            <span>
              {s.label}
              {s.rest && <span className="rest">{s.rest}</span>}
            </span>
          </NavLink>
        ))}
        <button type="button" className="sign-out" onClick={() => signOut()}>
          <LogOut size={16} />
          Cerrar sesión
        </button>
      </nav>
      <Routes>
        <Route index element={<Navigate to="conexiones" replace />} />
        <Route path="conexiones" element={<ConnectionsPage {...props} />} />
        <Route path="embeddings" element={<EmbeddingsPage {...props} />} />
        <Route path="fragmentacion" element={<ChunkingPage {...props} />} />
        <Route path="workspaces" element={<WorkspacesPage setup={setup} ws={ws} />} />
        <Route path="*" element={<Navigate to="conexiones" replace />} />
      </Routes>
    </div>
  )
}
