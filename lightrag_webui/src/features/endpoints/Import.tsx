import { Check, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { JobProgress } from '@/components/JobProgress'
import { Button, Callout, Card, KeyValues, SelectInput, TextInput } from '@/components/ui'
import { api } from '@/lib/api'
import { errText } from '@/lib/errors'
import { plural } from '@/lib/format'
import { isLive } from '@/lib/jobs'
import { toast, useApp } from '@/lib/store'
import type { Job } from '@/lib/types'

type Graph = { entities?: unknown[]; relationships?: unknown[] }
type Checked = { valid: boolean; problems?: string[]; entities?: number; relationships?: number }

const written = (n?: number) => (n || 0).toLocaleString('es-ES')

async function readGraph(file: File): Promise<Graph> {
  const json = JSON.parse(await file.text())
  if (!Array.isArray(json?.entities) && !Array.isArray(json?.relationships))
    throw new Error('El JSON necesita «entities» o «relationships».')
  return json
}

export function ImportCard() {
  const ws = useApp((s) => s.workspace)
  const [graph, setGraph] = useState<Graph | null>(null)
  const [name, setName] = useState('')
  const [unreadable, setUnreadable] = useState<string | null>(null)
  const [conflict, setConflict] = useState('update')
  const [batch, setBatch] = useState('100')
  const [checked, setChecked] = useState<Checked | null>(null)
  const [job, setJob] = useState<Job | null>(null)
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const open = async (file?: File) => {
    if (!file) return
    setName(file.name)
    setChecked(null)
    setJob(null)
    setUnreadable(null)
    try {
      setGraph(await readGraph(file))
    } catch (e) {
      setGraph(null)
      setUnreadable(e instanceof SyntaxError ? 'El archivo no es un JSON válido.' : errText(e))
    }
  }
  const follow = async (id: string) => {
    try {
      const next = await api.job(id)
      setJob(next)
      if (isLive(next)) timer.current = window.setTimeout(() => follow(id), 1000)
      else useApp.getState().bump()
    } catch (e) {
      toast({ kind: 'err', title: 'No se puede seguir la importación', text: errText(e) })
    }
  }
  const call = async (dry_run: boolean) => {
    setBusy(true)
    try {
      const r = await api.importGraph({
        entities: graph?.entities || [],
        relationships: graph?.relationships || [],
        on_conflict: conflict,
        batch_size: Math.max(1, Math.min(2000, Number(batch) || 100)),
        dry_run
      })
      if (dry_run) setChecked(r)
      else {
        setChecked(null)
        setJob(r)
        follow(r.id)
      }
    } catch (e) {
      toast({
        kind: 'err',
        title: dry_run ? 'No se pudo validar' : 'No se pudo importar',
        text: errText(e)
      })
    } finally {
      setBusy(false)
    }
  }
  const content =
    graph &&
    `${plural(graph.entities?.length || 0, 'entidad', 'entidades')} · ${plural(graph.relationships?.length || 0, 'relación', 'relaciones')}`
  return (
    <Card
      title="Importar grafo"
      desc={<>Escribe en {ws} con el mismo formato que insert_custom_kg de la librería.</>}
      p16
    >
      <label
        className={`drop ${over ? 'over-it' : ''}`}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          open(e.dataTransfer.files[0])
        }}
      >
        <Upload size={20} />
        <b>{name || 'Suelta un JSON con entities y relationships'}</b>
        <span className="small muted">{content || 'o llama a POST /graph/import'}</span>
        <input
          type="file"
          accept="application/json,.json"
          className="sr"
          aria-label="Archivo JSON con el grafo"
          onChange={(e) => {
            open(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </label>
      {unreadable && (
        <Callout kind="err" title="No se puede leer el archivo">
          {unreadable}
        </Callout>
      )}
      <ul className="checks">
        <li>
          <Check size={16} />
          Repetir la carga no duplica nada: cada entidad se reconoce por su nombre y cada relación,
          por sus dos entidades.
        </li>
        <li>
          <Check size={16} />
          No llama al LLM. Solo calcula los embeddings, por lotes.
        </li>
      </ul>
      <div className="fields" style={{ ['--min' as any]: '130px' }}>
        <TextInput
          label="Tamaño de lote"
          mono
          value={batch}
          onChange={(e) => setBatch(e.target.value)}
          inputMode="numeric"
        />
        <SelectInput
          label="Si ya existe"
          value={conflict}
          onChange={setConflict}
          options={[
            { value: 'update', label: 'Actualizar' },
            { value: 'skip', label: 'Omitir' }
          ]}
        />
      </div>
      <div className="inline">
        <Button
          kind="out"
          icon={<Check size={16} />}
          disabled={!graph || busy}
          onClick={() => call(true)}
        >
          Validar
        </Button>
        <Button
          kind="pri"
          icon={<Upload size={16} />}
          busy={busy}
          disabled={!graph || isLive(job)}
          onClick={() => call(false)}
        >
          Importar
        </Button>
      </div>
      {checked &&
        (checked.valid ? (
          <Callout kind="ok" title="El archivo es válido">
            {plural(checked.entities || 0, 'entidad', 'entidades')} y{' '}
            {plural(checked.relationships || 0, 'relación', 'relaciones')} listas para importar.
          </Callout>
        ) : (
          <Callout kind="err" title="El archivo tiene problemas">
            {(checked.problems || []).slice(0, 5).join(' · ')}
          </Callout>
        ))}
      {job &&
        (job.status === 'done' ? (
          <Callout kind="ok" title="Importación terminada">
            {job.message}
          </Callout>
        ) : job.status === 'failed' ? (
          <Callout kind="err" title="La importación falló">
            {job.message}
          </Callout>
        ) : job.status === 'cancelled' ? (
          <Callout title="Importación cancelada">
            Lo escrito se queda: {job.message || 'nada'}.
          </Callout>
        ) : (
          <JobProgress
            key={job.id}
            job={job}
            label="Importando grafo"
            unit="entidades y relaciones"
            stop="Cancelar importación"
            onStop={() => undefined}
          >
            <KeyValues
              rows={[
                ['Creadas', written(job.detail?.created)],
                ['Actualizadas', written(job.detail?.updated)],
                ['Omitidas', written(job.detail?.skipped)]
              ]}
            />
          </JobProgress>
        ))}
    </Card>
  )
}
