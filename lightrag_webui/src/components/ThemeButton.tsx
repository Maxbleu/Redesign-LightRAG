import { Moon, Sun } from 'lucide-react'
import { useApp } from '@/lib/store'

export function ThemeButton() {
  const { theme, setTheme } = useApp()
  const dark = theme === 'dark'
  const label = dark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'
  return (
    <button
      type="button"
      className="hbtn"
      aria-label={label}
      title={label}
      onClick={() => setTheme(dark ? 'light' : 'dark')}
    >
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  )
}
