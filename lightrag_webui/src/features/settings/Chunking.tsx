import { Play, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button, Callout, Card, Field, Loading, TextInput, TitleRow } from '@/components/ui'
import { STRATEGIES } from '@/features/documents/describe'
import { useTypes } from '@/features/graph/state'
import { typeKey, typeName } from '@/features/graph/types'
import { api } from '@/lib/api'
import { errText } from '@/lib/errors'
import { plural } from '@/lib/format'
import type { ExtractionResult } from '@/lib/types'
import {
  Overrides,
  type PageProps,
  SaveBar,
  SettingFixed,
  SettingSelect,
  SettingSwitch,
  SettingText
} from './form'
import { type Form, useSettingsForm } from './useSettingsForm'

const KEYS = [
  'GRAPHRAG_CHUNK_STRATEGY',
  'CHUNK_SIZE',
  'CHUNK_P_SIZE',
  'CHUNK_OVERLAP_SIZE',
  'CHUNK_F_SPLIT_BY_CHARACTER',
  'CHUNK_F_SPLIT_BY_CHARACTER_ONLY',
  'GRAPHRAG_ENTITY_TYPES',
  'ENTITY_EXTRACTION_USE_JSON',
  'SUMMARY_LANGUAGE',
  'MAX_GLEANING',
  'FORCE_LLM_SUMMARY_ON_MERGE',
  'SUMMARY_MAX_TOKENS',
  'SUMMARY_LENGTH_RECOMMENDED',
  'SUMMARY_CONTEXT_SIZE',
  'MAX_ASYNC_LLM',
  'MAX_PARALLEL_INSERT'
]
const LANGS = Object.entries({
  Spanish: 'Español',
  English: 'Inglés',
  French: 'Francés',
  German: 'Alemán',
  Italian: 'Italiano',
  Portuguese: 'Portugués',
  Catalan: 'Catalán',
  Chinese: 'Chino',
  Japanese: 'Japonés'
})

/** Qué hace cada estrategia con el texto, para elegir sin salir de la página. */
const ABOUT: Record<string, string> = {
  F: 'Corta cada N tokens, sin mirar el contenido.',
  R: 'Corta por párrafos, luego por líneas y luego por frases, hasta que cada fragmento cabe.',
  V: 'Corta donde cambia el tema: compara los embeddings de cada frase, así que hace más llamadas.',
  P: 'Junta los párrafos y las tablas de cada apartado en Word y Markdown. Los demás formatos, sin títulos que leer, usan R.'
}

type EntityType = { name: string; description: string }
const readTypes = (raw: string): EntityType[] => {
  try {
    const list = JSON.parse(raw || '[]')
    return Array.isArray(list)
      ? list.map((x) =>
          typeof x === 'string'
            ? { name: x, description: '' }
            : { name: String(x?.name || ''), description: String(x?.description || '') }
        )
      : []
  } catch {
    return []
  }
}

function EntityTypes({ form }: { form: Form }) {
  const raw = form.text('GRAPHRAG_ENTITY_TYPES')
  const list = useMemo(() => readTypes(raw), [raw])
  const [name, setName] = useState('')
  const [open, setOpen] = useState<number | null>(null)
  const write = (next: EntityType[]) =>
    form.set('GRAPHRAG_ENTITY_TYPES', next.length ? JSON.stringify(next) : '')
  const change = (i: number, next: Partial<EntityType>) =>
    write(list.map((t, j) => (j === i ? { ...t, ...next } : t)))
  const add = () => {
    const added = name.trim()
    if (added && !list.some((t) => t.name.toLowerCase() === added.toLowerCase()))
      write([...list, { name: added, description: '' }])
    setName('')
  }
  const type = open !== null ? list[open] : undefined
  return (
    <div className="stack g8">
      <span className="lbl">Tipos de entidad</span>
      <div className="inline">
        {list.map((t, i) => (
          <span key={i} className={`type-chip ${open === i ? 'on' : ''}`}>
            <button
              type="button"
              aria-expanded={open === i}
              title={t.description || 'Añadir una descripción para el LLM'}
              onClick={() => setOpen(open === i ? null : i)}
            >
              {t.name || 'Sin nombre'}
            </button>
            <button
              type="button"
              aria-label={`Quitar el tipo ${t.name}`}
              onClick={() => {
                setOpen(null)
                write(list.filter((_, j) => j !== i))
              }}
            >
              <X size={14} />
            </button>
          </span>
        ))}
        <input
          aria-label="Añadir tipo de entidad"
          className="type-add"
          placeholder="Añadir tipo…"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={add}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            }
          }}
        />
      </div>
      {type && open !== null && (
        <div className="fields" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 2fr)' }}>
          <TextInput
            label="Nombre"
            value={type.name}
            onChange={(e) => change(open, { name: e.target.value })}
          />
          <TextInput
            label="Descripción para el LLM"
            value={type.description}
            placeholder="Opcional: qué entra en este tipo y qué no"
            onChange={(e) => change(open, { description: e.target.value })}
          />
        </div>
      )}
      <div className="hint">
        GRAPHRAG_ENTITY_TYPES · pulsa uno para describirlo; con la lista vacía se usan los de
        LightRAG
      </div>
    </div>
  )
}

function ExtractionTest() {
  const [text, setText] = useState('Lewis Hamilton ganó en Silverstone con Mercedes.')
  const [found, setFound] = useState<ExtractionResult | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { color } = useTypes(found?.entities.map((e) => e.entity_type))
  const run = async () => {
    setBusy(true)
    setError('')
    try {
      setFound(await api.extractionTest(text))
    } catch (e) {
      setFound(null)
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card title="Prueba de extracción" p16>
      <Field id="x-t" label="Texto de ejemplo">
        <textarea
          id="x-t"
          className="textarea"
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </Field>
      <Button
        kind="out"
        icon={<Play size={16} />}
        busy={busy}
        disabled={!text.trim()}
        onClick={run}
      >
        Probar extracción
      </Button>
      {error && (
        <Callout kind="err" title="La prueba falló">
          {error}
        </Callout>
      )}
      {found && (
        <table className="tbl" aria-label="Entidades encontradas">
          <thead>
            <tr>
              <th scope="col">Entidad</th>
              <th scope="col">Tipo</th>
            </tr>
          </thead>
          <tbody>
            {found.entities.length === 0 && (
              <tr>
                <td colSpan={2} className="muted">
                  El LLM no devolvió entidades.
                </td>
              </tr>
            )}
            {found.entities.map((e) => (
              <tr key={e.entity_name} title={e.description}>
                <th scope="row">{e.entity_name}</th>
                <td>
                  <span className="badge">
                    <span className="dot" style={{ background: color(e.entity_type) }} />
                    {typeName(typeKey(e.entity_type))}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="small muted" style={{ margin: 0 }}>
        {found
          ? `${plural(found.relationships.length, 'relación', 'relaciones')} en ${(found.ms / 1000).toFixed(1).replace('.', ',')} s. `
          : 'Usa los ajustes ya guardados. '}
        No guarda nada en el grafo.
      </p>
    </Card>
  )
}

export function ChunkingPage({ scopeKey, scope, setup, ws }: PageProps) {
  const form = useSettingsForm(scopeKey)
  if (!form.view)
    return (
      <main className="gr-main">
        {form.loadError ? (
          <Callout kind="err" title="No se pudieron cargar los ajustes">
            {form.loadError}
          </Callout>
        ) : (
          <Loading />
        )}
      </main>
    )
  const strategy = form.text('GRAPHRAG_CHUNK_STRATEGY') || 'F'
  const upload = setup?.service?.max_upload_size
  return (
    <>
      <main className="gr-main">
        <TitleRow
          title="Fragmentación y extracción"
          sub="Cómo se parte cada documento y qué entidades busca el LLM. Afecta a los documentos nuevos."
          actions={scope}
        />
        <Overrides scopeKey={scopeKey} ws={ws} keys={KEYS} />
        <Card title="Fragmentación">
          <SettingSelect
            form={form}
            name="GRAPHRAG_CHUNK_STRATEGY"
            label="Estrategia"
            fallback="F"
            options={STRATEGIES.map((s) =>
              s.value === 'F' ? { ...s, label: `${s.label} (por defecto)` } : s
            )}
            hint={
              <>
                {ABOUT[strategy]} Un archivo puede llevar la suya en el nombre:{' '}
                <code className="mono">informe.[-R].pdf</code>.
              </>
            }
          />
          <div
            className="fields"
            style={{ ['--min' as any]: strategy === 'P' ? '180px' : '200px' }}
          >
            {strategy === 'P' && (
              <SettingText
                form={form}
                name="CHUNK_P_SIZE"
                label="Tamaño en Word y Markdown"
                placeholder="2000"
                hint="mayor, para no separar párrafos relacionados"
              />
            )}
            <SettingText
              form={form}
              name="CHUNK_SIZE"
              label={
                strategy === 'P'
                  ? 'Tamaño en los demás formatos'
                  : strategy === 'V'
                    ? 'Tamaño máximo'
                    : 'Tamaño'
              }
              placeholder="1200"
              hint="entre 500 y 1500 tokens funciona bien"
            />
            {strategy !== 'V' && (
              <SettingText
                form={form}
                name="CHUNK_OVERLAP_SIZE"
                label="Solapamiento"
                placeholder="100"
                hint="tokens repetidos entre fragmentos"
              />
            )}
          </div>
          {strategy === 'F' && (
            <>
              <SettingText
                form={form}
                name="CHUNK_F_SPLIT_BY_CHARACTER"
                label="Separador previo"
                hint={
                  <>
                    opcional; corta primero por este texto. Una línea en blanco se escribe{' '}
                    <span className="mono">\n\n</span>
                  </>
                }
              />
              <SettingSwitch
                form={form}
                name="CHUNK_F_SPLIT_BY_CHARACTER_ONLY"
                label="Error si un segmento supera el tamaño"
                desc="en vez de volver a dividirlo; solo con separador previo"
              />
            </>
          )}
        </Card>
        <Card title="Extracción de entidades">
          <EntityTypes form={form} />
          <div className="fields" style={{ ['--min' as any]: '220px' }}>
            <SettingSelect
              form={form}
              name="SUMMARY_LANGUAGE"
              label="Idioma de los resúmenes"
              fallback="English"
              options={LANGS.map(([value, label]) => ({ value, label }))}
            />
            <SettingText
              form={form}
              name="MAX_GLEANING"
              label="Pasadas extra de extracción"
              placeholder="1"
              hint="más pasadas encuentran más, pero cuestan más"
            />
            <SettingFixed
              name="MAX_EXTRACT_INPUT_TOKENS"
              label="Máx. tokens de entrada"
              value={setup?.service?.max_extract_input_tokens ?? 20480}
            />
          </div>
          <SettingSwitch
            form={form}
            name="ENTITY_EXTRACTION_USE_JSON"
            label="Salida JSON estructurada"
            desc="más lenta, más fiable con modelos pequeños"
          />
        </Card>
        <Card
          title="Fusión de descripciones"
          desc="Cuando una entidad sale en varios fragmentos, sus descripciones se juntan y, si son muchas, el LLM las resume."
        >
          <div className="fields pairs" style={{ ['--min' as any]: '260px' }}>
            <SettingText
              form={form}
              name="FORCE_LLM_SUMMARY_ON_MERGE"
              label="Resumir con LLM desde"
              placeholder="8"
              hint="descripciones"
            />
            <SettingText
              form={form}
              name="SUMMARY_MAX_TOKENS"
              label="Máx. tokens de la descripción"
              placeholder="1200"
            />
            <SettingText
              form={form}
              name="SUMMARY_LENGTH_RECOMMENDED"
              label="Longitud recomendada del resumen"
              placeholder="600"
            />
            <SettingText
              form={form}
              name="SUMMARY_CONTEXT_SIZE"
              label="Contexto enviado al LLM"
              placeholder="12000"
            />
          </div>
        </Card>
        <Card title="Concurrencia">
          <div className="fields" style={{ ['--min' as any]: '180px' }}>
            <SettingText
              form={form}
              name="MAX_ASYNC_LLM"
              label="Llamadas simultáneas al LLM"
              placeholder="4"
            />
            <SettingText
              form={form}
              name="MAX_PARALLEL_INSERT"
              label="Documentos en paralelo"
              placeholder="3"
            />
            <SettingFixed
              name="MAX_UPLOAD_SIZE"
              label="Subida máxima (MB)"
              value={upload ? Math.round(upload / 1024 / 1024) : 'Sin límite'}
            />
          </div>
        </Card>
        <SaveBar form={form} keys={KEYS} />
      </main>
      <aside className="gr-aside" aria-label="Efecto de los cambios">
        <Card title="Qué cambia al guardar" p16>
          <ol className="num steps">
            <li>Los documentos nuevos usan los valores nuevos.</li>
            <li>Los ya procesados no se tocan; para aplicárselos, bórralos y vuelve a subirlos.</li>
            <li>Cambiar el tamaño de fragmento no cambia el espacio vectorial.</li>
          </ol>
        </Card>
        <ExtractionTest />
      </aside>
    </>
  )
}
