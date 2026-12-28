/** Formulario de ajustes: cada campo es una variable de LightRAG guardada para todos los workspaces o solo para uno. */
import { Check, Loader2, MoreHorizontal, RotateCw, Undo2 } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import {
  Button,
  Callout,
  Field,
  FieldName,
  SelectInput,
  Switch,
  TextInput,
  useFixedBar
} from '@/components/ui'
import { api } from '@/lib/api'
import { plural } from '@/lib/format'
import { toast, useApp } from '@/lib/store'
import type { SetupStatus, TestResult } from '@/lib/types'
import { fieldError, type Form } from './useSettingsForm'

/** Lo que recibe cada página de ajustes. `scopeKey` es el workspace que se edita, o «_global». */
export type PageProps = {
  scopeKey: string
  scope: ReactNode
  setup: SetupStatus | null
  ws: string
}

/** Elegir otro proveedor. La dirección, la clave y el modelo del anterior no le valen; al volver al guardado, se recuperan. */
export function ProviderSelect({
  form,
  keys,
  options,
  fallback,
  host
}: {
  form: Form
  keys: { binding: string; host: string; secret: string; model: string }
  options: { value: string; label: string }[]
  fallback: string
  host: (provider: string) => string | undefined
}) {
  const change = (to: string) => {
    const saved = form.item(keys.binding)?.value
    if (to === saved || (!saved && to === 'null')) return form.restore(Object.values(keys))
    form.set(keys.binding, to)
    if ([to, form.text(keys.binding) || fallback].every((v) => v.startsWith('openai'))) return
    form.set(keys.host, host(to) || null)
    form.set(keys.secret, null)
    form.set(keys.model, '')
  }
  return (
    <SettingSelect
      form={form}
      name={keys.binding}
      label="Proveedor"
      options={options}
      fallback={fallback}
      onChange={change}
    />
  )
}

/** De dónde sale el valor que se ve. Los que nadie ha tocado no llevan nota: el campo enseña el valor por defecto en gris. */
function useSource() {
  const ws = useApp((s) => s.workspace)
  return (form: Form, name: string) => {
    const source = form.item(name)?.source
    if (source === 'workspace') return `solo en ${ws}`
    if (source === 'global')
      return form.scopeKey === '_global' ? '' : 'heredado de todos los workspaces'
    return source === 'env' ? 'variable del servicio' : ''
  }
}

/** El nombre de la variable solo se parte por un guion bajo. */
const note = (name: string, source: string, hint?: ReactNode) => (
  <>
    <FieldName>{name}</FieldName>
    {source && ` · ${source}`}
    {hint ? <> · {hint}</> : null}
  </>
)

export function SettingText({
  form,
  name,
  label,
  hint,
  placeholder,
  mono = true,
  type = 'text',
  className
}: {
  form: Form
  name: string
  label: ReactNode
  hint?: ReactNode
  placeholder?: string
  mono?: boolean
  type?: string
  className?: string
}) {
  const source = useSource()(form, name)
  return (
    <TextInput
      label={label}
      mono={mono}
      type={type}
      className={className}
      error={fieldError(form, name)}
      value={form.text(name)}
      placeholder={placeholder}
      onChange={(e) => form.set(name, e.target.value)}
      hint={note(name, source, hint)}
      autoComplete="off"
      spellCheck={false}
    />
  )
}

/** Variable del servicio que LightRAG lee al arrancar: se enseña, pero se cambia en Railway. */
export function SettingFixed({
  name,
  label,
  value
}: {
  name: string
  label: ReactNode
  value: ReactNode
}) {
  return (
    <TextInput
      label={label}
      mono
      readOnly
      value={String(value ?? '')}
      hint={note(name, 'variable del servicio')}
    />
  )
}

export function SettingSecret({
  form,
  name,
  label,
  hint,
  refused
}: {
  form: Form
  name: string
  label: ReactNode
  hint?: ReactNode
  refused?: boolean
}) {
  const it = form.item(name)
  const removed = !!it?.set && form.changed.includes(name) && form.text(name) === ''
  const source = useSource()(form, name)
  // solo se puede quitar lo que está guardado en la capa que se edita
  const own =
    !!it?.set &&
    (it.source === 'workspace' || (it.source === 'global' && form.scopeKey === '_global'))
  const error = fieldError(form, name) || (refused && 'El proveedor no acepta esta clave.')
  return (
    <Field
      id={`s-${name}`}
      label={label}
      error={error || null}
      hint={note(name, it?.set ? source : '', hint || 'se guarda cifrada')}
    >
      <div className="inline" style={{ flexWrap: 'nowrap' }}>
        <input
          id={`s-${name}`}
          className="input"
          type="password"
          aria-invalid={error ? true : undefined}
          autoComplete="new-password"
          value={form.text(name)}
          onChange={(e) => form.set(name, e.target.value)}
          placeholder={
            removed
              ? 'Se quitará al guardar'
              : it?.set
                ? `Guardada (${it.hint}). Escribe otra`
                : 'Sin clave'
          }
        />
        {own && !removed && (
          <Button kind="ghost" onClick={() => form.set(name, null)}>
            Quitar
          </Button>
        )}
      </div>
    </Field>
  )
}

export function SettingSelect({
  form,
  name,
  label,
  options,
  hint,
  fallback,
  onChange
}: {
  form: Form
  name: string
  label: ReactNode
  options: { value: string; label: string }[]
  hint?: ReactNode
  fallback?: string
  onChange?: (v: string) => void
}) {
  const source = useSource()(form, name)
  const cur = form.text(name) || fallback || ''
  const opts =
    options.some((o) => o.value === cur) || !cur
      ? options
      : [{ value: cur, label: cur }, ...options]
  return (
    <SelectInput
      label={label}
      value={cur}
      onChange={onChange || ((v) => form.set(name, v))}
      options={opts}
      error={fieldError(form, name)}
      hint={note(name, source, hint)}
    />
  )
}

export function SettingSwitch({
  form,
  name,
  label,
  desc,
  fallback = false
}: {
  form: Form
  name: string
  label: ReactNode
  desc?: ReactNode
  fallback?: boolean
}) {
  return (
    <Switch
      label={label}
      desc={note(name, '', desc)}
      checked={form.bool(name, fallback)}
      onChange={(v) => form.set(name, v ? 'true' : 'false')}
    />
  )
}

/** Aviso en «Todos los workspaces» cuando el workspace activo tiene valores propios en la página. */
export function Overrides({
  scopeKey,
  ws,
  keys
}: {
  scopeKey: string
  ws: string
  keys: string[]
}) {
  const epoch = useApp((st) => st.epoch)
  const [own, setOwn] = useState<string[]>([])
  const wanted = scopeKey === '_global' && !!ws
  useEffect(() => {
    if (wanted)
      api
        .settings(ws)
        .then((v) => setOwn(keys.filter((k) => v.values[k]?.source === 'workspace')))
        .catch(() => setOwn([]))
  }, [wanted, ws, epoch, keys])
  if (!wanted || !own.length) return null
  return (
    <Callout
      title={`${ws} tiene ${plural(own.length, 'ajuste propio', 'ajustes propios')} en esta página`}
    >
      {own.join(', ')}. Para verlos o cambiarlos, elige «Solo {ws}».
    </Callout>
  )
}

/** Sin cambios es una línea más de la página; con cambios, o recién guardado, se queda a la vista. */
export function SaveBar({
  form,
  keys,
  onTest,
  testing,
  onSave
}: {
  form: Form
  keys: string[]
  onTest?: () => void
  testing?: boolean
  onSave?: () => void
}) {
  const mine = form.changed.filter((k) => keys.includes(k))
  const done = !mine.length && !form.saving && form.saved
  const [seen, setSeen] = useState<unknown>(null)
  useEffect(() => {
    if (!form.saved) return
    const timer = setTimeout(() => setSeen(form.saved), 10000)
    return () => clearTimeout(timer)
  }, [form.saved])
  const save =
    onSave ||
    (() =>
      form
        .save(keys)
        .then(
          (r) =>
            r?.error &&
            toast({ kind: 'err', title: 'Guardado, pero el workspace no arranca', text: r.error })
        ))
  const pending = !!mine.length || form.saving || (!!done && done !== seen)
  const bar = useFixedBar(pending)
  return (
    <div ref={bar} role="status" className={`save-bar ${pending ? 'pending' : ''}`}>
      <span className="grow">
        {form.saving ? (
          <>
            <Loader2 size={16} className="spin hl" />
            {mine.some(form.isSecret) ? 'Guardando y cifrando la clave…' : 'Guardando…'}
          </>
        ) : mine.length ? (
          <>
            <MoreHorizontal size={16} className="hl" />
            {plural(mine.length, 'cambio sin guardar', 'cambios sin guardar')}
          </>
        ) : done ? (
          <>
            <Check size={16} />
            {done.error
              ? 'Guardado, pero el workspace no arranca'
              : 'Guardado · se aplica a las operaciones nuevas'}
          </>
        ) : (
          'Sin cambios pendientes'
        )}
      </span>
      {onTest && (
        <Button kind="out" icon={<RotateCw size={16} />} busy={testing} onClick={onTest}>
          Probar conexión
        </Button>
      )}
      {done && done.undo ? (
        <Button kind="ghost" icon={<Undo2 size={16} />} onClick={form.undo}>
          Deshacer
        </Button>
      ) : (
        <>
          <Button kind="ghost" disabled={!mine.length || form.saving} onClick={form.discard}>
            Descartar
          </Button>
          <Button kind="pri" busy={form.saving} disabled={!mine.length} onClick={save}>
            Guardar cambios
          </Button>
        </>
      )}
    </div>
  )
}

/** Resultado de probar una conexión: lo comprobado, punto por punto, o el error del proveedor. */
export function TestView({ r }: { r: TestResult | null | undefined }) {
  if (!r) return null
  const at =
    r.at && new Date(r.at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
  if (!r.ok)
    return (
      <Callout
        kind="err"
        title={['La prueba falló', at, r.ms !== undefined && `${r.ms} ms`]
          .filter(Boolean)
          .join(' · ')}
      >
        {r.error}
      </Callout>
    )
  const checks = [
    `Responde en ${r.ms ?? '—'} ms`,
    r.detail,
    r.sample && `Respuesta de prueba: «${r.sample}»`,
    at && `Probada a las ${at}`
  ].filter(Boolean)
  return (
    <ul className="checks" role="status">
      {checks.map((c) => (
        <li key={String(c)}>
          <Check size={15} />
          {c}
        </li>
      ))}
    </ul>
  )
}
