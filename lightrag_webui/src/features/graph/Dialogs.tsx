import { Check, GitMerge, Plus, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import {
  Button,
  Callout,
  Dialog,
  Field,
  KeyValues,
  SelectInput,
  TextInput,
  whileOpen
} from '@/components/ui'
import { lightrag } from '@/lib/api'
import { alreadyExists, errText } from '@/lib/errors'
import { plural } from '@/lib/format'
import { toast } from '@/lib/store'
import type { GraphNode } from '@/lib/types'
import { similarNames } from './similar'
import { paragraphs, sources } from './sources'
import { typeKey, typeName } from './types'

const OTHER = '\u0000otro'

/** Tipo de entidad: los que ya usa el workspace, o uno nuevo. */
export function TypeField({
  value,
  onChange,
  types
}: {
  value: string
  onChange: (v: string) => void
  types: string[]
}) {
  const known = types.includes(typeKey(value))
  const [free, setFree] = useState(!known && value !== '')
  if (free || (!known && value !== '') || !types.length)
    return (
      <TextInput
        label="Tipo"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        mono
        hint={
          types.length ? (
            <button
              type="button"
              className="link"
              onClick={() => {
                setFree(false)
                onChange(types[0])
              }}
            >
              Elegir uno existente
            </button>
          ) : undefined
        }
      />
    )
  return (
    <SelectInput
      label="Tipo"
      value={known ? typeKey(value) : ''}
      onChange={(v) => {
        if (v === OTHER) {
          setFree(true)
          onChange('')
        } else onChange(v)
      }}
      options={[
        ...(known ? [] : [{ value: '', label: 'Sin tipo' }]),
        ...types.map((t) => ({
          value: t,
          label: typeName(t).toLowerCase() === t ? t : `${t} · ${typeName(t)}`
        })),
        { value: OTHER, label: 'Otro tipo…' }
      ]}
    />
  )
}

export const EditDialog = whileOpen(function EditDialog({
  open,
  onClose,
  node,
  degree,
  types,
  onSaved,
  onMerge
}: {
  open: boolean
  onClose: () => void
  node: GraphNode
  degree: number
  types: string[]
  onSaved: (name: string) => void
  onMerge: (other: string) => void
}) {
  const original = useMemo(
    () => ({
      name: node.id,
      type: String(node.properties.entity_type || ''),
      desc: paragraphs(node.properties.description).join('\n\n')
    }),
    [node]
  )
  const [form, setForm] = useState(original)
  const [busy, setBusy] = useState(false)
  const [clash, setClash] = useState<string | null>(null)
  const name = form.name.trim()
  const renamed = name !== original.name
  const changes: Record<string, string> = {}
  if (renamed) changes.entity_name = name
  if (form.type !== original.type) changes.entity_type = form.type.trim()
  if (form.desc !== original.desc) changes.description = form.desc
  const save = async () => {
    setBusy(true)
    setClash(null)
    try {
      await lightrag.editEntity(node.id, changes, true, false)
      toast({ kind: 'ok', title: 'Entidad guardada' })
      onSaved(name)
      onClose()
    } catch (e) {
      if (renamed && alreadyExists(e)) setClash(name)
      else toast({ kind: 'err', title: 'No se pudo guardar', text: errText(e) })
    } finally {
      setBusy(false)
    }
  }
  const from = sources(node.properties)
  return (
    <Dialog open={open} onClose={onClose} title="Editar entidad">
      <div className="fields" style={{ ['--min' as any]: '180px' }}>
        <TextInput
          label="Nombre"
          value={form.name}
          onChange={(e) => {
            setForm({ ...form, name: e.target.value })
            setClash(null)
          }}
        />
        <TypeField
          value={form.type}
          onChange={(type) => setForm((f) => ({ ...f, type }))}
          types={types}
        />
      </div>
      <Field id="ge-desc" label="Descripción">
        <textarea
          id="ge-desc"
          className="textarea"
          rows={5}
          value={form.desc}
          onChange={(e) => setForm({ ...form, desc: e.target.value })}
        />
      </Field>
      <TextInput
        label="Fuente"
        value={from.files.join(', ') || from.text}
        readOnly
        mono
        hint="Documento o carga de la que sale la entidad. No se edita: cambia al procesar documentos."
      />
      {clash ? (
        <Callout kind="err" title={`Ya existe «${clash}»`}>
          Son dos entidades distintas en el grafo. Si hablan de lo mismo, puedes fusionarlas.
          <div style={{ marginTop: 10 }}>
            <Button
              kind="out"
              size="sm"
              icon={<GitMerge size={15} />}
              onClick={() => {
                onClose()
                onMerge(clash)
              }}
            >
              Fusionar con «{clash}»
            </Button>
          </div>
        </Callout>
      ) : renamed && name ? (
        <Callout
          title={
            degree === 1
              ? 'Renombrar mueve su relación'
              : `Renombrar mueve sus ${degree} relaciones`
          }
        >
          Si ya existe una entidad con el nombre nuevo, se ofrece fusionarlas.
        </Callout>
      ) : null}
      <div className="inline end">
        <Button kind="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button
          kind="pri"
          icon={<Check size={16} />}
          busy={busy}
          onClick={save}
          disabled={!name || !Object.keys(changes).length}
        >
          Guardar
        </Button>
      </div>
    </Dialog>
  )
})

export const MergeDialog = whileOpen(function MergeDialog({
  open,
  onClose,
  base,
  first,
  everyone,
  onMerged
}: {
  open: boolean
  onClose: () => void
  base: string
  first?: string | null
  everyone: string[]
  onMerged: (name: string) => void
}) {
  const [names, setNames] = useState(first ? [base, first] : [base])
  const [target, setTarget] = useState(base)
  const [text, setText] = useState('')
  const [found, setFound] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  // vecinas de cada entidad: de aquí sale cuántas relaciones quedarán de verdad
  const [around, setAround] = useState<Record<string, { near: string[]; type: string } | null>>({})
  useEffect(() => {
    names
      .filter((n) => !(n in around))
      .forEach((n) => {
        setAround((a) => ({ ...a, [n]: null }))
        lightrag
          .graphs(n, 1, 1000)
          .then((g) =>
            setAround((a) => ({
              ...a,
              [n]: {
                near: [
                  ...new Set(
                    g.edges
                      .filter((e) => e.source === n || e.target === n)
                      .map((e) => (e.source === n ? e.target : e.source))
                  )
                ].filter((m) => m !== n),
                type: String(g.nodes.find((x) => x.id === n)?.properties.entity_type || '')
              }
            }))
          )
          .catch(() => undefined)
      })
  }, [names, around])
  useEffect(() => {
    if (!text.trim()) return
    const t = setTimeout(
      () =>
        lightrag
          .searchLabels(text.trim(), 8)
          .then(setFound)
          .catch(() => setFound([])),
      200
    )
    return () => clearTimeout(t)
  }, [text])
  const suggested = useMemo(() => similarNames(base, everyone), [base, everyone])
  const options = (text.trim() ? found : suggested).filter((n) => !names.includes(n))
  const add = (n: string) => {
    setNames((l) => (l.includes(n) ? l : [...l, n]))
    setText('')
  }
  const known = names.every((n) => around[n])
  const left = known
    ? new Set(names.flatMap((n) => around[n]!.near).filter((n) => !names.includes(n))).size
    : null
  const before = known
    ? names.reduce((s, n) => s + around[n]!.near.filter((m) => !names.includes(m)).length, 0)
    : 0
  const merge = async () => {
    setBusy(true)
    try {
      await lightrag.mergeEntities(
        names.filter((n) => n !== target),
        target
      )
      // LightRAG se queda con el tipo de la primera que borra: se devuelve el de la que se conserva
      const type = around[target]?.type
      if (type && names.some((n) => around[n]?.type !== type))
        await lightrag
          .editEntity(target, { entity_type: type }, false, false)
          .catch(() => undefined)
      toast({ kind: 'ok', title: `${names.length} entidades fusionadas en «${target}»` })
      onMerged(target)
      onClose()
    } catch (e) {
      toast({ kind: 'err', title: 'No se pudo fusionar', text: errText(e) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onClose={onClose} title="Fusionar entidades" wide>
      <p className="small muted" style={{ margin: 0 }}>
        Une duplicados en una sola entidad: sus relaciones pasan a la que se conserva. No se puede
        deshacer.
      </p>
      <div className="field">
        <label htmlFor="gm-add">Añadir una entidad repetida</label>
        <input
          id="gm-add"
          className="input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              if (options[0]) add(options[0])
            }
          }}
          autoComplete="off"
          placeholder="Escribe su nombre"
        />
        {options.length > 0 && (
          <div className="inline" style={{ marginTop: 2 }}>
            {!text.trim() && <span className="small muted">Nombres parecidos:</span>}
            {options.map((n) => (
              <button key={n} type="button" className="chip as-btn" onClick={() => add(n)}>
                <Plus size={13} />
                {n}
              </button>
            ))}
          </div>
        )}
        {!options.length && !text.trim() && names.length === 1 && (
          <div className="hint">No hay otra entidad con un nombre parecido.</div>
        )}
      </div>
      <fieldset className="merge-list">
        <legend className="lbl">Entidad que se conserva</legend>
        <ul>
          {names.map((n) => (
            <li key={n}>
              <label className={target === n ? 'on' : ''}>
                <input
                  type="radio"
                  name="gm-target"
                  checked={target === n}
                  onChange={() => setTarget(n)}
                />
                <span className="grow name">{n}</span>
                <span className="small muted">
                  {around[n] ? plural(around[n]!.near.length, 'relación', 'relaciones') : '…'}
                </span>
              </label>
              {n !== base && (
                <Button
                  kind="ghost"
                  aria-label={`Quitar ${n}`}
                  icon={<X size={16} />}
                  onClick={() => {
                    setNames(names.filter((x) => x !== n))
                    if (target === n) setTarget(base)
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      </fieldset>
      {names.length > 1 && (
        <KeyValues
          rows={[
            [
              'Resultado',
              left === null ? '…' : `1 entidad · ${plural(left, 'relación', 'relaciones')}`
            ],
            [
              'Relaciones repetidas',
              left === null
                ? '…'
                : before === left
                  ? 'Ninguna'
                  : `${before - left} · queda la de mayor peso`
            ],
            ['Descripciones', 'Se juntan todas, sin resumir']
          ]}
        />
      )}
      <div className="inline end">
        <Button kind="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button
          kind="pri"
          icon={<GitMerge size={16} />}
          busy={busy}
          disabled={names.length < 2 || !known}
          onClick={merge}
        >
          Fusionar {names.length > 1 ? `${names.length} en 1` : ''}
        </Button>
      </div>
    </Dialog>
  )
})
