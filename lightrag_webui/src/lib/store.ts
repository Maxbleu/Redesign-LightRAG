/** Lo que comparten todas las pantallas: tema, workspace activo, avisos y estado del pipeline. */
import { create } from 'zustand'
import type { Pipeline } from './pipeline'
import { local } from './storage'

const THEME = 'GR-THEME'
const WORKSPACE = 'GR-WORKSPACE'

export type Theme = 'dark' | 'light'

/**
 * Un error dura hasta que se cierra o se cambia de página. Con `brief` se va solo, porque la pantalla ya marca el fallo.
 * Con `retry` ofrece «Reintentar» y dura hasta el siguiente aviso, para no repetir algo ya resuelto.
 */
export type Toast = {
  id: number
  at: number
  kind: 'ok' | 'err' | 'info'
  title: string
  text?: string
  brief?: boolean
  retry?: () => void
}
export type NewToast = Omit<Toast, 'id' | 'at'>

type AppState = {
  theme: Theme
  workspace: string
  searchOpen: boolean
  toasts: Toast[]
  pipeline: Pipeline | null
  /** sube cada vez que cambia algo que obliga a recargar datos (workspace, ajustes) */
  epoch: number
  setTheme: (theme: Theme) => void
  setWorkspace: (workspace: string) => void
  setSearchOpen: (open: boolean) => void
  bump: () => void
  toast: (toast: NewToast) => void
  dismiss: (id: number) => void
  /** Al cambiar de página sobran los errores de la anterior; uno recién salido aún no se ha leído. */
  dismissSeen: () => void
}

let toastId = 1

export const useApp = create<AppState>((set, get) => ({
  theme: local.get(THEME) === 'light' ? 'light' : 'dark',
  workspace: local.get(WORKSPACE) ?? '',
  searchOpen: false,
  toasts: [],
  pipeline: null,
  epoch: 0,
  setTheme: (theme) => {
    local.set(THEME, theme)
    set({ theme })
  },
  setWorkspace: (workspace) => {
    local.set(WORKSPACE, workspace)
    set({ workspace, epoch: get().epoch + 1, pipeline: null })
  },
  setSearchOpen: (searchOpen) => set({ searchOpen }),
  bump: () => set({ epoch: get().epoch + 1 }),
  toast: (toast) => {
    const id = toastId++
    set({ toasts: [...get().toasts.filter((x) => !x.retry), { ...toast, id, at: Date.now() }] })
    if (toast.kind !== 'err' || toast.brief)
      setTimeout(() => get().dismiss(id), toast.brief ? 8000 : 5000)
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((x) => x.id !== id) }),
  dismissSeen: () =>
    set({ toasts: get().toasts.filter((x) => x.kind !== 'err' || Date.now() - x.at < 3000) })
}))

export const toast = (t: NewToast) => useApp.getState().toast(t)
