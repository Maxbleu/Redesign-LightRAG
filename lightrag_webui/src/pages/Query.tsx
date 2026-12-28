import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, Check, RotateCw, Square } from 'lucide-react'
import { Button, Card, TitleRow } from '@/components/ui'
import { Answer } from '@/features/query/Answer'
import {
  DEFAULTS,
  isMode,
  loadOptions,
  MODES,
  type QueryOptions,
  saveOptions
} from '@/features/query/options'
import { Parameters } from '@/features/query/Parameters'
import { Retrieved } from '@/features/query/Retrieved'
import { useConversation } from '@/features/query/useConversation'
import { errText } from '@/lib/errors'
import { addToHistory, readHistory } from '@/lib/queryHistory'
import { toast, useApp } from '@/lib/store'

/** Cada workspace tiene su conversación, su historial y sus parámetros. Lo que se está escribiendo pasa de uno a otro. */
export default function QueryPage() {
  const ws = useApp((s) => s.workspace)
  const [params] = useSearchParams()
  const [question, setQuestion] = useState(params.get('q') || '')
  return <Conversation key={ws} ws={ws} question={question} setQuestion={setQuestion} />
}

function Conversation({
  ws,
  question,
  setQuestion
}: {
  ws: string
  question: string
  setQuestion: (text: string) => void
}) {
  const [params] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const wanted = params.get('mode')
  const [mode, setMode] = useState(isMode(wanted) ? wanted : 'mix')
  const [options, setOptions] = useState<QueryOptions>(DEFAULTS)
  const [ready, setReady] = useState(false)
  const [history, setHistory] = useState(() => readHistory(ws))
  const [saving, setSaving] = useState(false)
  const talk = useRef<HTMLElement>(null)
  const { messages, busy, ask, stop } = useConversation(options)

  useEffect(() => {
    let alive = true
    loadOptions(ws)
      .then((saved) => {
        if (!alive) return
        setOptions(saved.options)
        if (saved.mode && !wanted) setMode(saved.mode)
      })
      .catch(() => undefined)
      .finally(() => alive && setReady(true))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws])

  const send = (text = question, how = mode) => {
    const asked = text.trim()
    if (!asked || busy) return
    setQuestion('')
    setHistory(addToHistory(ws, { q: asked, mode: how, at: Date.now() }))
    ask(asked, how)
  }

  // desde la traza del grafo se llega ya con la pregunta hecha; un enlace suelto solo la deja escrita
  const sent = useRef(false)
  useEffect(() => {
    if (!ready || sent.current || !location.state?.send || !params.get('q')) return
    sent.current = true
    navigate('/consulta', { replace: true })
    send(params.get('q')!, mode)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  // al preguntar, la pregunta sube al principio de la ventana y la respuesta se lee debajo
  useEffect(() => {
    if (!messages.length) return
    const answer = talk.current?.querySelector('.turn:last-child')
    answer?.previousElementSibling?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [messages.length])

  // «Reintentar» guarda lo que haya puesto al pulsarlo, no lo de entonces
  const again = useRef<() => void>(() => undefined)
  const saveDefaults = async () => {
    setSaving(true)
    try {
      await saveOptions(ws, options, mode)
      toast({ kind: 'ok', title: `Guardado como predeterminado de ${ws}` })
    } catch (e) {
      toast({
        kind: 'err',
        title: 'No se pudo guardar',
        text: errText(e),
        retry: () => again.current()
      })
    } finally {
      setSaving(false)
    }
  }
  useEffect(() => {
    again.current = saveDefaults
  })

  const last = messages.findLast((m) => m.found)
  return (
    <div className="gr-body">
      <main className="gr-main">
        <TitleRow
          title="Consulta"
          sub={`Workspace ${ws} · modo ${mode}. Cada respuesta enseña qué entidades, relaciones y fragmentos recupera LightRAG.`}
        />
        <Card
          title="Modo de consulta"
          desc="Define qué recupera LightRAG antes de generar la respuesta."
          p16
        >
          <div role="radiogroup" aria-label="Modo de consulta" className="modes">
            {MODES.map(({ id, text }) => (
              <label key={id} className={mode === id ? 'on' : ''}>
                <span className="inline" style={{ flexWrap: 'nowrap' }}>
                  <input
                    type="radio"
                    name="q-mode"
                    value={id}
                    checked={mode === id}
                    onChange={() => setMode(id)}
                  />
                  <span className="mono" style={{ fontWeight: 600 }}>
                    {id}
                  </span>
                </span>
                <span className="small muted">{text}</span>
              </label>
            ))}
          </div>
        </Card>

        <section ref={talk} aria-label="Conversación" aria-live="polite" className="stack g20">
          {messages.length === 0 && history.length === 0 && (
            <p className="muted small" style={{ margin: 0 }}>
              Escribe una pregunta abajo. Las respuestas salen del workspace {ws}.
            </p>
          )}
          {messages.map((message, i) =>
            message.role === 'user' ? (
              <div key={i} className="bubble">
                {message.text}
              </div>
            ) : (
              <Answer key={i} message={message} writing={busy && i === messages.length - 1} />
            )
          )}
        </section>

        {last && <Retrieved key={last.question} message={last} />}

        {history.length > 0 && (
          <Card title="Historial reciente" p16>
            <ul className="history">
              {history.slice(0, 8).map((past) => (
                <li key={past.at}>
                  <span className="badge mono">{past.mode}</span>
                  <span className="grow">{past.q}</span>
                  <Button
                    kind="ghost"
                    size="sm"
                    className="at-end"
                    icon={<RotateCw size={16} />}
                    disabled={busy}
                    aria-label={`Repetir: ${past.q}`}
                    onClick={() => {
                      setMode(past.mode)
                      send(past.q, past.mode)
                    }}
                  >
                    Repetir
                  </Button>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault()
            send()
          }}
        >
          <label htmlFor="q-text" className="sr">
            Pregunta
          </label>
          <textarea
            id="q-text"
            rows={2}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Escribe tu pregunta…"
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
              e.preventDefault()
              send()
            }}
          />
          {busy ? (
            <Button kind="out" icon={<Square size={14} />} onClick={stop}>
              Parar
            </Button>
          ) : (
            <Button
              kind="pri"
              type="submit"
              icon={<ArrowRight size={16} />}
              disabled={!question.trim() || !ready}
            >
              Enviar
            </Button>
          )}
        </form>
      </main>

      <aside className="gr-aside" aria-label="Parámetros de consulta">
        <Parameters options={options} set={(part) => setOptions((all) => ({ ...all, ...part }))} />
        <Button
          kind="out"
          icon={<Check size={16} />}
          busy={saving}
          className="full"
          title={`Se guarda en Postgres para el workspace ${ws}`}
          onClick={saveDefaults}
        >
          Guardar como predeterminado
        </Button>
      </aside>
    </div>
  )
}
