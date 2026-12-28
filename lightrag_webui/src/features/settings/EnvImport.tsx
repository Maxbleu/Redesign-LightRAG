import { Upload } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, Card } from '@/components/ui'
import { api } from '@/lib/api'
import { errText } from '@/lib/errors'
import { plural } from '@/lib/format'
import { toast } from '@/lib/store'
import { parseEnv } from './env'

type Known = { key: string; secret: boolean }

/** Guarda en Postgres, para todos los workspaces, los ajustes de un .env de LightRAG que se pueden cambiar desde la interfaz. */
export function EnvImport({ onDone }: { onDone: () => void }) {
  const [known, setKnown] = useState<Known[]>([])
  const [values, setValues] = useState<Record<string, string> | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    api
      .settingsSchema()
      .then((r) => setKnown(r.settings.filter((s) => !s.ui_only)))
      .catch(() => setKnown([]))
  }, [])
  const taken = known.filter(({ key }) => values?.[key])
  const ignored = Object.keys(values || {}).length - taken.length
  const save = async () => {
    setBusy(true)
    try {
      const r = await api.saveSettings(
        '_global',
        Object.fromEntries(taken.map(({ key }) => [key, values![key]]))
      )
      toast({
        kind: r.error ? 'err' : 'ok',
        title: plural(taken.length, 'ajuste guardado', 'ajustes guardados'),
        text: r.error
      })
      setValues(null)
      onDone()
    } catch (e) {
      toast({ kind: 'err', title: 'No se pudieron guardar', text: errText(e) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card
      title="¿Ya usabas LightRAG?"
      desc="Sube su archivo .env y se guardan aquí los ajustes que tenías."
      p16
    >
      <label className="btn out full">
        <Upload size={16} />
        Importar ajustes desde un .env
        <input
          type="file"
          className="sr"
          accept=".env,text/plain"
          onChange={async (e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) setValues(parseEnv(await file.text()))
          }}
        />
      </label>
      {values && (
        <p className="small" style={{ margin: 0 }}>
          {plural(taken.length, 'ajuste reconocido', 'ajustes reconocidos')},{' '}
          {taken.filter((k) => k.secret).length} de ellos claves que se cifran. {ignored} sin usar:
          son variables del servicio o están vacías.
        </p>
      )}
      {taken.length > 0 && (
        <Button kind="pri" className="full" busy={busy} onClick={save}>
          Guardar {plural(taken.length, 'ajuste', 'ajustes')}
        </Button>
      )}
    </Card>
  )
}
