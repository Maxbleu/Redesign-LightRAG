/** Consulta con respuesta en directo: POST /query/stream manda una línea JSON por trozo de texto (NDJSON). */
import { lightrag } from './api'
import { apiPrefix } from './config'
import { sessionHeaders } from './http'

type Handlers = {
  onChunk: (text: string) => void
  onRefs?: (refs: any[]) => void
  onDone?: (seconds?: number) => void
  onError?: (message: string) => void
}

export async function queryStream(body: object, handlers: Handlers, signal?: AbortSignal) {
  const send = () =>
    fetch(`${apiPrefix}/query/stream`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/x-ndjson',
        ...sessionHeaders()
      },
      body: JSON.stringify({ ...body, stream: true }),
      signal
    })

  let response = await send()
  if (response.status === 401) {
    // el cliente común renueva el token de invitado, o lleva a la pantalla de acceso si la sesión caducó
    await lightrag.pipeline()
    response = await send()
  }
  if (!response.ok || !response.body) {
    const failure = await response.json().catch(() => null)
    handlers.onError?.(
      typeof failure?.detail === 'string' ? failure.detail : `HTTP ${response.status}`
    )
    return
  }

  let seconds: number | undefined
  const read = (line: string) => {
    if (!line.trim()) return
    try {
      const part = JSON.parse(line)
      if (part.references) handlers.onRefs?.(part.references)
      if (typeof part.response === 'string') handlers.onChunk(part.response)
      if (part.error) handlers.onError?.(String(part.error))
      if (typeof part.response_time === 'number') seconds = part.response_time
    } catch {
      /* línea incompleta */
    }
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let pending = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    const lines = (pending + decoder.decode(value, { stream: true })).split('\n')
    pending = lines.pop() ?? ''
    lines.forEach(read)
  }
  handlers.onDone?.(seconds)
}
