/** Lo que se edita en una página de ajustes: valores guardados, cambios sin guardar y errores de cada campo. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { errText, fieldErrors } from '@/lib/errors'
import { toast, useApp } from '@/lib/store'
import type { SettingsView } from '@/lib/types'

type Draft = Record<string, string | boolean | null>

export function useSettingsForm(scopeKey: string) {
  const epoch = useApp((s) => s.epoch)
  const [view, setView] = useState<SettingsView | null>(null)
  const [draft, setDraft] = useState<Draft>({})
  const [saving, setSaving] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  /** Lo último guardado aquí: `undo` son los valores de antes, si se puede volver a ellos. */
  const [saved, setSaved] = useState<{
    scopeKey: string
    error?: string | null
    undo: Record<string, string | null> | null
  } | null>(null)
  const load = useCallback(() => {
    api
      .settings(scopeKey)
      .then((v) => {
        setView(v)
        setDraft({})
        setErrors({})
        setLoadError(null)
      })
      .catch((e) => setLoadError(errText(e)))
  }, [scopeKey])
  useEffect(() => {
    if (scopeKey) load()
  }, [load, epoch, scopeKey])
  const item = (name: string) => view?.values[name]
  const isSecret = (name: string) => !!item(name) && 'set' in (item(name) as object)
  const text = (name: string): string =>
    name in draft ? (draft[name] === null ? '' : String(draft[name])) : (item(name)?.value ?? '')
  const bool = (name: string, fallback = false) => {
    const v = text(name)
    return v === '' ? fallback : v === 'true'
  }
  const set = useCallback((name: string, v: string | boolean | null) => {
    setDraft((d) => ({ ...d, [name]: v }))
    setErrors((all) =>
      name in all
        ? Object.fromEntries(Object.entries(all).filter(([other]) => other !== name))
        : all
    )
  }, [])
  const changed = Object.keys(draft).filter((k) => {
    const d = draft[k]
    if (isSecret(k)) return d === null ? !!item(k)?.set : d !== ''
    return String(d ?? '') !== String(item(k)?.value ?? '')
  })
  const payload = (keys?: string[]) =>
    Object.fromEntries(
      changed
        .filter((k) => !keys || keys.includes(k))
        .map((k) => [k, draft[k] === '' ? null : draft[k]])
    )
  const latest = useRef<(keys?: string[], undoable?: boolean) => Promise<SettingsView | null>>(
    async () => null
  )
  const save = async (keys?: string[], undoable = true): Promise<SettingsView | null> => {
    const body = payload(keys)
    const sent = Object.keys(body)
    if (!sent.length) return view
    // lo que no estaba guardado en esta capa vuelve a heredarse; una clave de antes no se puede recuperar
    const layer = scopeKey === '_global' ? 'global' : 'workspace'
    const undo =
      !undoable || sent.some(isSecret)
        ? null
        : Object.fromEntries(
            sent.map((k) => [k, (item(k)?.source === layer && item(k)?.value) || null])
          )
    setSaving(true)
    try {
      const r = await api.saveSettings(scopeKey, body)
      setSaved({ scopeKey, error: r.error, undo })
      setView(r)
      setDraft((d) => Object.fromEntries(Object.entries(d).filter(([k]) => !(k in body))))
      setErrors({})
      return r
    } catch (e) {
      const refused = fieldErrors(e)
      setErrors(refused)
      if (Object.keys(refused).length) {
        toast({ kind: 'err', brief: true, title: 'No se pudo guardar', text: errText(e) })
        return null
      }
      // «Reintentar» guarda lo que haya escrito al pulsarlo, y entonces sigue quien esperaba el resultado
      return new Promise((resolve) =>
        toast({
          kind: 'err',
          title: 'No se pudo guardar',
          text: errText(e),
          retry: () => resolve(latest.current(keys, undoable))
        })
      )
    } finally {
      setSaving(false)
    }
  }
  useEffect(() => {
    latest.current = save
  })
  const undo = async () => {
    if (saved?.scopeKey !== scopeKey || !saved.undo) return
    setSaving(true)
    try {
      await api.saveSettings(scopeKey, saved.undo)
      setSaved(null)
      useApp.getState().bump()
    } catch (e) {
      toast({ kind: 'err', title: 'No se pudo deshacer', text: errText(e) })
    } finally {
      setSaving(false)
    }
  }
  const discard = () => {
    setDraft({})
    setErrors({})
  }
  /** Estos campos vuelven a lo guardado. */
  const restore = (keys: string[]) =>
    setDraft((d) => Object.fromEntries(Object.entries(d).filter(([k]) => !keys.includes(k))))
  return {
    view,
    item,
    isSecret,
    text,
    bool,
    set,
    changed,
    payload,
    save,
    saving,
    saved: saved?.scopeKey === scopeKey ? saved : null,
    undo,
    errors,
    discard,
    restore,
    load,
    loadError,
    scopeKey
  }
}
export type Form = ReturnType<typeof useSettingsForm>

/** Por qué no se puede guardar lo escrito en el campo. */
export const fieldError = (form: Form, name: string) =>
  form.errors[name] && `${form.errors[name][0].toUpperCase()}${form.errors[name].slice(1)}.`
