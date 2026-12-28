import { Copy } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, Dialog, Field, Loading, SelectInput, TextInput } from '@/components/ui'
import { api, lightrag } from '@/lib/api'
import { copyText } from '@/lib/clipboard'
import { alreadyExists, errText } from '@/lib/errors'
import { plural } from '@/lib/format'
import { toast, useApp } from '@/lib/store'
import type { Doc } from '@/lib/types'
import { STRATEGIES } from './describe'

export function InsertTextDialog({
  open,
  onClose,
  onDone
}: {
  open: boolean
  onClose: () => void
  onDone: () => void
}) {
  const [text, setText] = useState('')
  const [name, setName] = useState('')
  const [strategy, setStrategy] = useState('')
  const [busy, setBusy] = useState(false)
  const send = async () => {
    setBusy(true)
    try {
      await lightrag.insertText(
        text,
        name.trim() || undefined,
        STRATEGIES.find((s) => s.value === strategy)?.name
      )
      toast({
        kind: 'ok',
        title: 'Texto en cola',
        text: 'El LLM extraerá sus entidades y relaciones.'
      })
      setText('')
      setName('')
      onClose()
    } catch (e) {
      toast({
        kind: 'err',
        title: 'No se pudo enviar',
        text: alreadyExists(e) ? 'Ya hay un documento con ese nombre.' : errText(e)
      })
    } finally {
      setBusy(false)
      onDone()
    }
  }
  return (
    <Dialog open={open} onClose={onClose} title="Insertar texto" wide>
      <TextInput
        label="Nombre del documento"
        hint="Opcional. Es el que aparece en la lista y en las referencias de las respuestas."
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="notas_de_carrera.md"
      />
      <Field id="it-text" label="Texto">
        <textarea
          id="it-text"
          className="textarea"
          rows={10}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </Field>
      <SelectInput
        label="Fragmentación"
        value={strategy}
        onChange={setStrategy}
        hint="P no aparece porque necesita los títulos y tablas de un archivo Word o Markdown."
        options={[
          { value: '', label: 'La del workspace (Ajustes › Fragmentación)' },
          ...STRATEGIES.filter((s) => s.value !== 'P')
        ]}
      />
      <div className="inline end">
        <Button kind="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button kind="pri" busy={busy} disabled={!text.trim()} onClick={send}>
          Enviar
        </Button>
      </div>
    </Dialog>
  )
}

export function TextDialog({ doc, onClose }: { doc: Doc | null; onClose: () => void }) {
  return doc && <DocumentText key={doc.id} doc={doc} onClose={onClose} />
}

function DocumentText({ doc, onClose }: { doc: Doc; onClose: () => void }) {
  const [content, setContent] = useState<string | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    api
      .documentText(doc.id)
      .then((r) => {
        if (alive) setContent(r.content)
      })
      .catch((e) => {
        if (alive) setError(errText(e))
      })
    return () => {
      alive = false
    }
  }, [doc.id])
  return (
    <Dialog open onClose={onClose} title={doc.file_path || 'Texto insertado'} wide>
      <div className="inline between">
        <p className="small muted" style={{ margin: 0 }}>
          El texto que LightRAG ha leído de este documento
          {content ? `, ${plural(content.length, 'carácter', 'caracteres')}` : ''}.
        </p>
        {content && (
          <Button
            kind="out"
            size="sm"
            icon={<Copy size={15} />}
            onClick={() => copyText(content, 'Texto copiado')}
          >
            Copiar
          </Button>
        )}
      </div>
      {error ? (
        <p className="danger small" style={{ margin: 0 }}>
          {error}
        </p>
      ) : content === null ? (
        <Loading />
      ) : (
        <pre className="code plain" tabIndex={0}>
          {content || 'El documento está vacío.'}
        </pre>
      )}
    </Dialog>
  )
}

const ENGINES: Record<string, string> = {
  legacy: 'Lector estándar',
  native: 'Lector con estructura (títulos, tablas e imágenes)',
  mineru: 'MinerU',
  docling: 'Docling'
}

export function FormatsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [data, setData] = useState<{
    supported_extensions: string[]
    engines: Record<string, string[]>
  } | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (open && !data)
      lightrag
        .supportedTypes()
        .then(setData)
        .catch((e) => setError(errText(e)))
  }, [open, data])
  const list = (all: string[]) => (
    <div className="inline" style={{ gap: 6 }}>
      {all.map((x) => (
        <span key={x} className="badge mono">
          {x}
        </span>
      ))}
    </div>
  )
  return (
    <Dialog open={open} onClose={onClose} title="Formatos admitidos" wide>
      {error ? (
        <p className="danger small" style={{ margin: 0 }}>
          {error}
        </p>
      ) : !data ? (
        <Loading />
      ) : (
        <>
          {list(data.supported_extensions)}
          {Object.entries(data.engines)
            .filter(([name]) => name !== 'legacy')
            .map(([name, all]) => (
              <div key={name} className="stack g8">
                <h3 className="h3">{ENGINES[name] || name}</h3>
                <p className="small muted" style={{ margin: 0 }}>
                  Se elige con una pista en el nombre del archivo:{' '}
                  <code className="mono">
                    informe.[{name}]{all[0]}
                  </code>
                </p>
                {list(all)}
              </div>
            ))}
        </>
      )}
    </Dialog>
  )
}

export function LogDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const lines = useApp((s) => s.pipeline)?.history_messages || []
  return (
    <Dialog open={open} onClose={onClose} title="Registro del pipeline" wide>
      <p className="small muted" style={{ margin: 0 }}>
        Mensajes del servicio, tal como los escribe LightRAG.
      </p>
      <pre className="code" tabIndex={0}>
        {lines.slice(-200).join('\n') || 'Sin mensajes.'}
      </pre>
    </Dialog>
  )
}
