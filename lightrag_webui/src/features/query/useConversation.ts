import { useEffect, useRef, useState } from 'react'
import { lightrag } from '@/lib/api'
import { errText } from '@/lib/errors'
import { queryStream } from '@/lib/queryStream'
import { withoutThinking } from './answerText'
import { queryBody, type QueryOptions, some } from './options'

export type Message = {
  role: 'user' | 'assistant'
  text: string
  /** El resto, solo en las respuestas. */
  question?: string
  mode?: string
  refs?: any[]
  error?: string
  seconds?: number
  /** Lo que LightRAG ha recuperado para responder. */
  found?: any
}

/** Mensajes anteriores que se mandan con cada pregunta. */
const MEMORY = 6

/** Las preguntas y respuestas de esta visita. No se guardan. */
export function useConversation(options: QueryOptions) {
  const [messages, setMessages] = useState<Message[]>([])
  const [busy, setBusy] = useState(false)
  const running = useRef<AbortController | null>(null)
  useEffect(() => () => running.current?.abort(), [])

  const ask = async (question: string, mode: string) => {
    const history = messages
      .filter((m) => !m.error && m.text)
      .slice(-MEMORY)
      .map(({ role, text }) => ({ role, content: text }))
    const body = queryBody(question, mode, options)
    const change = (part: Partial<Message>) =>
      setMessages((all) => [...all.slice(0, -1), { ...all[all.length - 1], ...part }])
    const call = new AbortController()
    running.current = call
    setBusy(true)
    setMessages((all) => [
      ...all,
      { role: 'user', text: question },
      { role: 'assistant', text: '', mode, question }
    ])
    const started = performance.now()
    try {
      if (mode !== 'bypass') {
        // primero lo recuperado; la respuesta usa esas mismas palabras clave, así que sale de la traza que se ve
        const found = await lightrag.queryData(body).catch(() => null)
        if (call.signal.aborted) return
        if (found) {
          change({ found: found.data || found })
          const used = found.metadata?.keywords
          body.hl_keywords ||= some(used?.high_level)
          body.ll_keywords ||= some(used?.low_level)
        }
      }
      const request = { ...body, conversation_history: history }
      if (options.stream && !options.only_need_context) {
        let text = ''
        await queryStream(
          request,
          {
            onChunk: (chunk) => change({ text: withoutThinking((text += chunk)) }),
            onRefs: (refs) => change({ refs }),
            onError: (error) => change({ error })
          },
          call.signal
        )
      } else {
        const { response, references } = await lightrag.query(request)
        change({ text: withoutThinking(response || ''), refs: references })
      }
      change({ seconds: (performance.now() - started) / 1000 })
    } catch (e: any) {
      if (e?.name !== 'AbortError') change({ error: errText(e) })
    } finally {
      if (running.current === call) {
        setBusy(false)
        running.current = null
      }
    }
  }

  const stop = () => {
    running.current?.abort()
    running.current = null
    setBusy(false)
  }

  return { messages, busy, ask, stop }
}
