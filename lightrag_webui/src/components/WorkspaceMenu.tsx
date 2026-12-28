import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, ChevronDown, Folder, Plus, SlidersHorizontal } from 'lucide-react'
import { NewWorkspaceDialog } from '@/features/settings/NewWorkspace'
import { api } from '@/lib/api'
import { fitOnScreen } from '@/lib/dom'
import { plural } from '@/lib/format'
import { useApp } from '@/lib/store'
import type { Workspace } from '@/lib/types'

/** Workspace con el que trabaja toda la aplicación: elegir otro, crearlo o ir a gestionarlos. */
export function WorkspaceMenu() {
  const { workspace, setWorkspace } = useApp()
  const epoch = useApp((s) => s.epoch)
  const [open, setOpen] = useState(false)
  const [list, setList] = useState<Workspace[]>([])
  const [creating, setCreating] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const load = useCallback(() => {
    const before = useApp.getState().workspace
    api
      .workspaces()
      .then((r) => {
        setList(r.workspaces)
        // el guardado en este navegador puede haberse eliminado desde otro sitio
        if (useApp.getState().workspace === before && !r.workspaces.some((w) => w.id === before))
          setWorkspace(r.default)
      })
      .catch(() => undefined) // sin conexión: se reintenta al abrir
  }, [setWorkspace])
  useEffect(() => {
    load()
  }, [load, epoch])
  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  const ws = workspace || list.find((w) => w.default)?.id || '…'
  return (
    <div ref={ref} className="ws">
      <button
        type="button"
        className="btn out"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Workspace activo: ${ws}. Cambiar de workspace`}
        title={ws}
        onClick={() => {
          setOpen(!open)
          if (!open) load()
        }}
      >
        <Folder size={16} />
        <span className="clip">{ws}</span>
        <ChevronDown size={16} />
      </button>
      {open && (
        <div
          ref={fitOnScreen}
          className="gr-popover"
          role="menu"
          style={{ right: 0, top: 48, width: 300 }}
        >
          {list.map((w) => (
            <button
              key={w.id}
              type="button"
              role="menuitemradio"
              aria-checked={w.id === ws}
              className="menu-item"
              aria-current={w.id === ws ? 'true' : undefined}
              onClick={() => {
                setWorkspace(w.id)
                setOpen(false)
              }}
            >
              <span style={{ width: 16, display: 'flex' }}>
                {w.id === ws && <Check size={16} />}
              </span>
              <span className="grow" style={{ fontWeight: 600 }}>
                {w.id}
              </span>
              <span className="small muted">
                {w.entities
                  ? plural(w.entities, 'entidad', 'entidades')
                  : w.documents
                    ? 'sin entidades'
                    : 'vacío'}
              </span>
            </button>
          ))}
          <div className="menu-sep" />
          <button
            type="button"
            role="menuitem"
            className="menu-item"
            onClick={() => {
              setCreating(true)
              setOpen(false)
            }}
          >
            <Plus size={16} />
            Nuevo workspace…
          </button>
          <button
            type="button"
            role="menuitem"
            className="menu-item"
            onClick={() => {
              setOpen(false)
              navigate('/ajustes/workspaces')
            }}
          >
            <SlidersHorizontal size={16} />
            Gestionar workspaces
          </button>
        </div>
      )}
      <NewWorkspaceDialog
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={setWorkspace}
      />
    </div>
  )
}
