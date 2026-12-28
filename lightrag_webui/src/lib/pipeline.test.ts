import { describe, expect, test } from 'bun:test'
import { ingest, type Pipeline, stepText, timeLeft } from './pipeline'

const job = (history_messages: string[], more: Partial<Pipeline> = {}): Pipeline => ({
  busy: true,
  batchs: 2,
  cur_batch: 2,
  history_messages,
  latest_message: history_messages.at(-1),
  ...more
})
const started = [
  'Processing 2 document(s)',
  'Extracting stage 1/2: a.md',
  'Processing d-id: doc-a',
  'Extracting stage 2/2: b.md',
  'Processing d-id: doc-b'
]

describe('avance de la ingesta', () => {
  test('en reposo no hay avance', () => {
    expect(ingest(null)).toBeNull()
    expect(ingest({ busy: false })).toBeNull()
  })

  test('empezar todos los documentos no es terminarlos', () => {
    const now = ingest(job(started))!
    expect(now.pct).toBe(0)
    expect(now.done).toBe(0)
  })

  test('cada documento suma lo que lleva leído', () => {
    const now = ingest(job([...started, 'Chunk 1 of 2 extracted 4 Ent + 4 Rel doc-a-chunk-001']))!
    expect(now.docs).toEqual({ 'doc-a': 45, 'doc-b': 0 })
    expect(now.pct).toBe(23)
    expect(now.step).toBe('Extrayendo entidades del fragmento 1 de 2')
  })

  test('un documento terminado o fallido cuenta entero', () => {
    const now = ingest(
      job([
        ...started,
        'Merging stage 1/2: a.md',
        'Completed processing file 1/2: a.md',
        'Failed to extract document 2/2: b.md'
      ])
    )!
    expect(now.done).toBe(2)
    expect(now.pct).toBe(100)
  })

  test('un lote nuevo no arrastra los documentos del anterior', () => {
    const now = ingest(
      job([...started, 'Completed processing file 1/2: a.md', 'Processing 1 document(s)'], {
        batchs: 1
      })
    )!
    expect(now.done).toBe(0)
    expect(now.pct).toBe(0)
  })

  test('al borrar cuenta los documentos ya borrados', () => {
    const now = ingest(
      job(['Deleting document 2/4: doc-a'], {
        job_name: 'Deleting 4 Documents',
        batchs: 4,
        cur_batch: 2
      })
    )!
    expect([now.done, now.pct]).toEqual([1, 25])
  })

  test('los mensajes que no conoce se enseñan como llegan', () => {
    expect(stepText('Merged: `Ayrton Senna` | 1+0')).toBe(
      'Uniendo entidades y relaciones en el grafo'
    )
    expect(stepText('Something new')).toBe('Something new')
  })

  test('el tiempo que queda sale del ritmo que lleva', () => {
    const start = '2026-01-01T00:00:00Z'
    const at = (s: number) => Date.parse(start) + s * 1000
    expect(timeLeft(start, 50, at(180))).toBe('≈ 3 min')
    expect(timeLeft(start, 90, at(60))).toBe('< 1 min')
    expect(timeLeft(start, 2, at(180))).toBe('')
    expect(timeLeft(null, 50)).toBe('')
  })
})
