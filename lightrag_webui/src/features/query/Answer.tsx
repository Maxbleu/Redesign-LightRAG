import { lazy, Suspense } from 'react'
import { Loader2 } from 'lucide-react'
import { GraphIcon } from '@/components/GraphIcon'
import { withoutReferences } from './answerText'
import type { Message } from './useConversation'

const Markdown = lazy(() => import('@/components/Markdown'))

/** Una respuesta del modelo. `writing`: todavía se está escribiendo. */
export function Answer({ message, writing }: { message: Message; writing: boolean }) {
  const { refs, error, found, mode, seconds } = message
  const text = refs?.length ? withoutReferences(message.text) : message.text
  return (
    <div className="answer turn">
      <span className="mark">
        <GraphIcon size={16} strokeWidth={2} />
      </span>
      <div className="grow stack g8">
        {text ? (
          <Suspense fallback={<div style={{ whiteSpace: 'pre-wrap' }}>{text}</div>}>
            <Markdown text={text} />
          </Suspense>
        ) : writing ? (
          <span className="inline muted">
            <Loader2 size={15} className="spin" />
            {found || mode === 'bypass' ? 'Escribiendo la respuesta…' : 'Buscando en el grafo…'}
          </span>
        ) : (
          !error && <span className="muted">Sin respuesta.</span>
        )}
        {error && (
          <div className="danger" role="alert">
            {error}
          </div>
        )}
        {refs && refs.length > 0 && (
          <div className="refs">
            {refs.map((r: any, k: number) => (
              <div key={k}>
                [{r.reference_id ?? k + 1}] {r.file_path || r.source || ''}
              </div>
            ))}
          </div>
        )}
        {seconds !== undefined && !error && (
          <div className="small muted">
            {mode} · {seconds.toFixed(1).replace('.', ',')} s
          </div>
        )}
      </div>
    </div>
  )
}
