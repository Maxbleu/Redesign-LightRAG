import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Button, Dialog, TextInput, whileOpen } from '@/components/ui'
import { api } from '@/lib/api'
import { errText } from '@/lib/errors'
import { toast } from '@/lib/store'

export const NewWorkspaceDialog = whileOpen(function NewWorkspaceDialog({
  open,
  onClose,
  onCreated
}: {
  open: boolean
  onClose: () => void
  onCreated: (id: string) => void
}) {
  const [id, setId] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const valid = /^[A-Za-z0-9_]{1,64}$/.test(id)
  const create = async () => {
    setBusy(true)
    try {
      const r = await api.createWorkspace(id, description)
      toast(
        r.ready
          ? { kind: 'ok', title: `Workspace ${id} creado` }
          : { kind: 'err', title: `${id} creado, pero no arranca`, text: r.error }
      )
      onCreated(id)
      onClose()
    } catch (e) {
      toast({ kind: 'err', title: 'No se pudo crear', text: errText(e) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onClose={onClose} title="Nuevo workspace">
      <TextInput
        label="Nombre"
        mono
        value={id}
        onChange={(e) => setId(e.target.value)}
        hint="Letras, números y _ (máx. 64). Es el valor de la cabecera LIGHTRAG-WORKSPACE."
        error={id && !valid ? 'Solo letras sin tilde, números y _' : null}
        autoComplete="off"
      />
      <TextInput
        label="Descripción"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        hint="Opcional"
      />
      <p className="small muted" style={{ margin: 0 }}>
        Empieza vacío y con los ajustes comunes; puedes sobrescribirlos después.
      </p>
      <div className="inline end">
        <Button kind="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button kind="pri" icon={<Plus size={16} />} busy={busy} disabled={!valid} onClick={create}>
          Crear
        </Button>
      </div>
    </Dialog>
  )
})
