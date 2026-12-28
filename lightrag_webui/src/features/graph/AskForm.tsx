import { useState } from 'react'
import { ArrowRight, ChevronDown } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui'
import { plural } from '@/lib/format'
import type { Trace } from './state'

/** Preguntar aquí solo busca en el grafo: los modos sin grafo (naive y bypass) no dejan traza. */
const MODES = ['mix', 'hybrid', 'local', 'global']

type Props = {
  trace: Trace | null
  busy: boolean
  /** Entidades que hay dibujadas, para avisar si la traza las coge casi todas. */
  drawn: number
  onAsk: (question: string, mode: string) => void
  onClear: () => void
}

/** Pregunta sobre el lienzo: resalta las entidades y relaciones que LightRAG recupera para responderla. */
export function AskForm({ trace, busy, drawn, onAsk, onClear }: Props) {
  const [question, setQuestion] = useState(trace?.q || '')
  const [mode, setMode] = useState(trace && MODES.includes(trace.mode) ? trace.mode : 'mix')
  return (
    <form
      className="ask"
      data-over
      onSubmit={(e) => {
        e.preventDefault()
        if (question.trim()) onAsk(question.trim(), mode)
      }}
    >
      <div className="inline" style={{ flexWrap: 'nowrap' }}>
        <div className="select mode">
          <label htmlFor="g-mode" className="sr">
            Modo de consulta
          </label>
          <select id="g-mode" value={mode} onChange={(e) => setMode(e.target.value)}>
            {MODES.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          <span className="chev">
            <ChevronDown size={14} />
          </span>
        </div>
        <label htmlFor="g-q" className="sr">
          Pregunta al grafo
        </label>
        <input
          id="g-q"
          className="input bare"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Pregunta y mira qué parte del grafo recupera"
          autoComplete="off"
        />
        <Button
          kind="pri"
          busy={busy}
          aria-label="Resaltar lo que recupera la pregunta"
          title="Resaltar lo que recupera la pregunta"
          type="submit"
          icon={<ArrowRight size={18} />}
        />
      </div>
      {trace && (
        <TraceSummary
          trace={trace}
          drawn={drawn}
          onClear={() => {
            setQuestion('')
            onClear()
          }}
        />
      )}
    </form>
  )
}

function TraceSummary({
  trace,
  drawn,
  onClear
}: {
  trace: Trace
  drawn: number
  onClear: () => void
}) {
  const { entities, relations } = trace
  const between = relations.filter(([a, b]) => entities.includes(a) && entities.includes(b)).length
  return (
    <div className="inline between ask-trace">
      <span
        className="muted"
        title="Lo que LightRAG recupera para responder. Las relaciones finas tocan una entidad recuperada solo por un lado."
      >
        Traza resaltada: {plural(entities.length, 'entidad', 'entidades')} ·{' '}
        {plural(relations.length, 'relación', 'relaciones')}
        {between < relations.length && `, ${between} entre ellas`}
      </span>
      <span className="inline" style={{ gap: 16 }}>
        <Link
          className="link"
          to={`/consulta?q=${encodeURIComponent(trace.q)}&mode=${trace.mode}`}
          state={{ send: true }}
        >
          Ver respuesta y contexto
        </Link>
        <button type="button" className="link muted" onClick={onClear}>
          Limpiar traza
        </button>
      </span>
      {drawn > 12 && entities.length > drawn * 0.6 && (
        <span className="hint" style={{ flex: '1 1 100%' }}>
          La pregunta recupera casi todo el grafo. Con un top_k más bajo en Consulta, la traza se
          afina.
        </span>
      )}
    </div>
  )
}
