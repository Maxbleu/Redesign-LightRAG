/** Estado de la ingesta, leído del registro del pipeline de LightRAG. */
import { useEffect } from 'react'
import { lightrag } from './api'
import { useApp } from './store'

export type Pipeline = {
  busy: boolean
  job_name?: string
  job_start?: string | null
  /** documentos del trabajo y cuántos se han empezado */
  batchs?: number
  cur_batch?: number
  latest_message?: string
  history_messages?: string[]
  cancellation_requested?: boolean
  recovery_required?: boolean
  recovery_message?: string | null
}

export type Ingest = {
  title: string
  total: number
  /** documentos terminados, bien o mal */
  done: number
  pct: number
  step: string
  /** avance de cada documento que ya se ha empezado, por ID */
  docs: Record<string, number>
}

const BATCH = /^Processing \d+ document\(s\)/
const START = /^Extracting stage (\d+)\/\d+: (.*)/
const DOC_ID = /^Processing d-id: (\S+)/
const CHUNK = /^Chunk (\d+) of (\d+) extracted .* (\S+)-chunk-\S+$/
const MERGE = /^Merging stage (\d+)\//
const END =
  /^(?:Completed processing file|Failed to extract document|Merging stage failed in document) (\d+)\//
const DELETE = /^Deleting document (\d+)\/(\d+)/

/** Leer los fragmentos es casi todo el trabajo de un documento; unir lo extraído en el grafo es el resto. */
const READ = 90
const JOINING = 95

const STEPS: [RegExp, (m: RegExpExecArray) => string][] = [
  [CHUNK, (m) => `Extrayendo entidades del fragmento ${m[1]} de ${m[2]}`],
  [
    /^(Merging stage \d|Phase \d|Merged: |Completed merging|Chunks appended)/,
    () => 'Uniendo entidades y relaciones en el grafo'
  ],
  [/^Parsing/, () => 'Leyendo los archivos'],
  [/^Analyzing/, () => 'Analizando imágenes, tablas y fórmulas'],
  [START, (m) => `Empezando ${m[2]}`],
  [DOC_ID, () => 'Dividiendo el documento en fragmentos'],
  [/^Completed processing file \d+\/\d+: (.*)/, (m) => `Terminado ${m[1]}`],
  [DELETE, (m) => `Borrando el documento ${m[1]} de ${m[2]}`],
  [
    /^(All enqueued documents|Enqueued document processing pipeline stopped)/,
    () => 'Se han procesado todos los documentos en cola.'
  ],
  [
    /^(Starting document deletion|Processing \d+ document|Processing additional)/,
    () => 'Preparando los documentos'
  ]
]
export const stepText = (message = '') => {
  for (const [re, text] of STEPS) {
    const m = re.exec(message)
    if (m) return text(m)
  }
  return message
}

export const deleting = (p: Pipeline | null) => /delet|clear/i.test(p?.job_name || '')

/**
 * Avance real de la ingesta. `cur_batch` cuenta los documentos empezados, así que por sí solo marcaría el 100 %
 * con todos a medias: aquí cada documento suma lo que lleva leído, y solo cuenta entero cuando termina.
 */
export function ingest(p: Pipeline | null): Ingest | null {
  if (!p?.busy) return null
  const step = stepText(p.latest_message) || 'Preparando los documentos'
  if (deleting(p)) {
    const total = Math.max(1, p.batchs || 0)
    const done = Math.max(0, (p.cur_batch || 0) - 1)
    return {
      title: `Borrando · ${done} de ${total}`,
      total,
      done,
      pct: Math.round((100 * done) / total),
      step,
      docs: {}
    }
  }
  const files = new Map<string, { id?: string; pct: number }>()
  let current = ''
  for (const line of p.history_messages || []) {
    let m: RegExpExecArray | null
    if (BATCH.test(line)) files.clear()
    else if ((m = START.exec(line))) files.set((current = m[1]), { pct: 0 })
    else if ((m = DOC_ID.exec(line))) {
      const f = files.get(current)
      if (f) f.id = m[1]
    } else if ((m = CHUNK.exec(line))) {
      const id = m[3]
      const f = [...files.values()].find((x) => x.id === id)
      if (f) f.pct = Math.max(f.pct, (READ * Number(m[1])) / Number(m[2]))
    } else if ((m = END.exec(line))) files.set(m[1], { ...files.get(m[1]), pct: 100 })
    else if ((m = MERGE.exec(line))) {
      const f = files.get(m[1])
      if (f) f.pct = JOINING
    }
  }
  const all = [...files.values()]
  const total = Math.max(1, p.batchs || 0, files.size)
  const done = all.filter((f) => f.pct === 100).length
  return {
    title: total === 1 ? '1 documento en marcha' : `${done} de ${total} documentos terminados`,
    total,
    done,
    step,
    pct: Math.round(all.reduce((s, f) => s + f.pct, 0) / total),
    docs: Object.fromEntries(all.filter((f) => f.id).map((f) => [f.id, Math.round(f.pct)]))
  }
}

/** «≈ 3 min»: lo que queda si sigue al ritmo que lleva. Nada mientras no haya con qué calcularlo. */
export function timeLeft(start: string | null | undefined, pct: number, now = Date.now()) {
  const spent = (now - Date.parse(start || '')) / 1000
  if (!(spent > 5) || pct < 5 || pct >= 100) return ''
  const left = (spent * (100 - pct)) / pct
  return left < 60
    ? '< 1 min'
    : left < 5400
      ? `≈ ${Math.round(left / 60)} min`
      : `≈ ${Math.round(left / 3600)} h`
}

export async function refreshPipeline() {
  try {
    useApp.setState({ pipeline: await lightrag.pipeline() })
  } catch {
    useApp.setState({ pipeline: null })
  }
}

/** Consulta el pipeline mientras la interfaz está abierta: seguido cuando trabaja, de vez en cuando si no. */
export function usePipelinePolling() {
  const epoch = useApp((s) => s.epoch)
  useEffect(() => {
    let timer = 0
    let alive = true
    const tick = async () => {
      await refreshPipeline()
      if (alive) timer = window.setTimeout(tick, useApp.getState().pipeline?.busy ? 1500 : 4000)
    }
    tick()
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [epoch])
}
