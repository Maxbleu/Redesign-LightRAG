import { Copy, KeyRound, Plus } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import {
  Button,
  Card,
  ConfirmDialog,
  Dialog,
  Segmented,
  SelectInput,
  TextInput,
  whileOpen
} from '@/components/ui'
import { api } from '@/lib/api'
import { copyText } from '@/lib/clipboard'
import { errText } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { toast, useApp } from '@/lib/store'
import type { ApiKey, Workspace } from '@/lib/types'

type Created = { key: ApiKey; secret: string }
const scopeOf = (k?: ApiKey) =>
  `${k?.workspace || 'todos los workspaces'} · ${k?.scope === 'r' ? 'solo lectura' : 'lectura y escritura'}`

export function KeysCard() {
  const epoch = useApp((s) => s.epoch)
  const [keys, setKeys] = useState<ApiKey[] | null>(null)
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [creating, setCreating] = useState(false)
  const [created, setCreated] = useState<Created | null>(null)
  const [revoking, setRevoking] = useState<ApiKey | null>(null)
  const load = useCallback(
    () =>
      api
        .apiKeys()
        .then((r) => setKeys(r.keys))
        .catch((e) => {
          setKeys([])
          toast({ kind: 'err', title: 'No se pudieron cargar las claves', text: errText(e) })
        }),
    []
  )
  useEffect(() => {
    load()
    api
      .workspaces()
      .then((r) => setWorkspaces(r.workspaces))
      .catch(() => setWorkspaces([]))
  }, [load, epoch])
  const revoke = async () => {
    try {
      await api.revokeKey(revoking!.id)
      toast({ kind: 'ok', title: 'Clave revocada' })
      load()
    } catch (e) {
      toast({ kind: 'err', title: 'No se pudo revocar', text: errText(e) })
    }
  }
  return (
    <Card
      title="Claves de API"
      desc="Se muestran una sola vez al crearlas. En Postgres solo se guarda su hash."
    >
      <div className="tbl-wrap">
        <table className="tbl keys" aria-label="Claves de API">
          <thead>
            <tr>
              <th scope="col">Nombre</th>
              <th scope="col">Clave</th>
              <th scope="col">Alcance</th>
              <th scope="col">Último uso</th>
              <th scope="col">
                <span className="sr">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {keys?.length === 0 && (
              <tr>
                <td colSpan={5} className="muted">
                  Aún no hay claves. Crea una para tus flujos de n8n.
                </td>
              </tr>
            )}
            {keys?.map((k) => (
              <tr key={k.id}>
                <th scope="row">{k.name}</th>
                <td className="mono">{k.prefix}••••</td>
                <td>{scopeOf(k)}</td>
                <td className="muted" data-label="Último uso">
                  {k.last_used_at ? formatDate(k.last_used_at) : 'nunca'}
                </td>
                <td className="r">
                  <Button
                    kind="dng"
                    size="s34"
                    aria-label={`Revocar la clave ${k.name}`}
                    onClick={() => setRevoking(k)}
                  >
                    Revocar
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Button
        kind="pri"
        className="full"
        icon={<Plus size={16} />}
        onClick={() => setCreating(true)}
      >
        Crear clave
      </Button>
      <CreateDialog
        open={creating}
        onClose={() => setCreating(false)}
        workspaces={workspaces}
        onCreated={(r) => {
          setCreated(r)
          load()
        }}
      />
      {created && <SecretDialog created={created} onClose={() => setCreated(null)} />}
      <ConfirmDialog
        open={!!revoking}
        onClose={() => setRevoking(null)}
        title={`Revocar «${revoking?.name}»`}
        word="revocar"
        action="Revocar clave"
        onConfirm={revoke}
        text="Las llamadas con esta clave dejan de funcionar al momento; como mucho, 30 segundos después."
      />
    </Card>
  )
}

/** La única vez que se ve la clave entera: no se cierra sin confirmar que está guardada. */
function SecretDialog({ created, onClose }: { created: Created; onClose: () => void }) {
  const [kept, setKept] = useState(false)
  return (
    <Dialog open locked onClose={onClose} title={`Clave «${created.key.name}» creada`}>
      <p className="small" style={{ margin: 0 }}>
        Cópiala ahora. Después solo se verá el prefijo y no se podrá recuperar.
      </p>
      <div className="inline nowrap">
        <code className="input mono secret">{created.secret}</code>
        <Button
          kind="pri"
          icon={<Copy size={16} />}
          onClick={() => copyText(created.secret, 'Clave copiada')}
        >
          Copiar
        </Button>
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        Va en la cabecera X-API-Key. Alcance: {scopeOf(created.key)}.
      </p>
      <label className="tick">
        <input type="checkbox" checked={kept} onChange={(e) => setKept(e.target.checked)} />
        Ya la he guardado en un lugar seguro
      </label>
      <div className="inline end">
        <Button kind="pri" disabled={!kept} onClick={onClose}>
          Hecho
        </Button>
      </div>
    </Dialog>
  )
}

const CreateDialog = whileOpen(function CreateDialog({
  open,
  onClose,
  workspaces,
  onCreated
}: {
  open: boolean
  onClose: () => void
  workspaces: Workspace[]
  onCreated: (r: Created) => void
}) {
  const ws = useApp((s) => s.workspace)
  const [name, setName] = useState('')
  const [target, setTarget] = useState(ws)
  const [scope, setScope] = useState<ApiKey['scope']>('rw')
  const [busy, setBusy] = useState(false)
  const create = async () => {
    setBusy(true)
    try {
      onCreated(await api.createKey(name.trim(), target || null, scope))
      onClose()
    } catch (e) {
      toast({ kind: 'err', title: 'No se pudo crear la clave', text: errText(e) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onClose={onClose} title="Crear clave de API">
      <TextInput
        label="Nombre"
        value={name}
        onChange={(e) => setName(e.target.value)}
        hint="Para reconocerla, por ejemplo «n8n · ingesta F1DB»."
      />
      <SelectInput
        label="Workspace"
        value={target}
        onChange={setTarget}
        hint="Con un workspace, la clave no entra en los demás."
        options={[
          ...workspaces.map((w) => ({ value: w.id, label: w.id })),
          { value: '', label: 'Todos los workspaces' }
        ]}
      />
      <div className="field">
        <span className="lbl">Permisos</span>
        <div>
          <Segmented<ApiKey['scope']>
            label="Permisos"
            value={scope}
            onChange={setScope}
            items={[
              { value: 'rw', label: 'Lectura y escritura' },
              { value: 'r', label: 'Solo lectura' }
            ]}
          />
        </div>
        <span className="hint">
          Solo lectura permite consultar, buscar y listar. Ninguna clave puede gestionar claves,
          conexiones ni ajustes.
        </span>
      </div>
      <div className="inline end">
        <Button kind="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button
          kind="pri"
          icon={<KeyRound size={16} />}
          busy={busy}
          disabled={!name.trim()}
          onClick={create}
        >
          Crear clave
        </Button>
      </div>
    </Dialog>
  )
})
