import { AlertTriangle, Check, Info, Loader2, Upload, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button, Card } from '@/components/ui'
import type { Sent } from './useUploads'

export function AddCard({
  sent,
  onFiles,
  onDrop,
  onFormats
}: {
  sent: Sent[]
  onFiles: (files: FileList) => void
  onDrop: (key: number) => void
  onFormats: () => void
}) {
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  return (
    <Card title="Añadir documentos" p16>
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
          onFiles(e.dataTransfer.files)
        }}
      >
        <Upload size={22} />
        <span style={{ fontWeight: 500 }}>Suelta archivos aquí o pulsa para elegirlos</span>
        <span className="small muted">
          PDF, Word, Excel, PowerPoint, Markdown, texto, CSV, JSON y los demás formatos admitidos.
        </span>
        <input
          ref={input}
          type="file"
          multiple
          className="sr"
          onChange={(e) => {
            if (e.target.files?.length) onFiles(e.target.files)
            e.target.value = ''
          }}
        />
      </label>
      {sent.length > 0 && (
        <ul className="sent" aria-label="Archivos enviados">
          {sent.map((u) => (
            <li key={u.key}>
              {u.state === 'up' ? (
                <Loader2 size={14} className="spin" />
              ) : u.state === 'ok' ? (
                <Check size={14} />
              ) : (
                <AlertTriangle size={14} className="danger" />
              )}
              <span className="grow">
                <span className="clip" style={{ display: 'block' }}>
                  {u.name}
                </span>
                {u.msg && <span className="danger">{u.msg}</span>}
              </span>
              {u.state === 'err' ? (
                <Button
                  kind="ghost"
                  size="xs"
                  aria-label={`Quitar el aviso de ${u.name}`}
                  icon={<X size={14} />}
                  onClick={() => onDrop(u.key)}
                />
              ) : (
                <span className="muted">{u.state === 'up' ? `${u.pct} %` : 'En cola'}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      <div>
        <Button kind="ghost" className="at-start" icon={<Info size={16} />} onClick={onFormats}>
          Formatos admitidos
        </Button>
      </div>
    </Card>
  )
}
