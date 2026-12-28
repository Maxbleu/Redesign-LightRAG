import { useState } from 'react'
import { lightrag } from '@/lib/api'
import { alreadyExists, errText, failedWith } from '@/lib/errors'

export type Sent = {
  key: number
  name: string
  pct: number
  state: 'up' | 'ok' | 'err'
  msg?: string
}

const why = (e: unknown): string => {
  if (alreadyExists(e))
    return 'Ya hay un documento con ese nombre: bórralo antes de subir otra versión.'
  if (failedWith(e, 413)) return 'Supera el tamaño máximo del servicio (MAX_UPLOAD_SIZE).'
  return errText(e)
}

let keys = 1

/** Envía los archivos de uno en uno. Los que entran en cola se quitan solos de la lista; los errores se quedan. */
export function useUploads(onSent: () => void) {
  const [sent, setSent] = useState<Sent[]>([])
  const change = (key: number, next: Partial<Sent>) =>
    setSent((all) => all.map((x) => (x.key === key ? { ...x, ...next } : x)))
  const drop = (key: number) => setSent((all) => all.filter((x) => x.key !== key))
  const upload = async (files: Iterable<File>) => {
    const batch = [...files].map((file) => ({ file, key: keys++ }))
    setSent((all) => [
      ...batch.map(({ file, key }): Sent => ({ key, name: file.name, pct: 0, state: 'up' })),
      ...all
    ])
    for (const { file, key } of batch) {
      try {
        const r = await lightrag.upload(file, (pct) => change(key, { pct }))
        if (r?.status === 'failure') change(key, { state: 'err', msg: r.message })
        else {
          change(key, { state: 'ok', pct: 100 })
          setTimeout(() => drop(key), 5000)
        }
      } catch (e) {
        change(key, { state: 'err', msg: why(e) })
      }
      onSent()
    }
  }
  return { sent, upload, drop }
}
