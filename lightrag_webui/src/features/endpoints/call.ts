/** La llamada de prueba de un endpoint: lo que hay escrito, cómo se manda y qué responde. */
import { useState } from 'react'
import { readToken } from '@/lib/auth'
import { apiPrefix } from '@/lib/config'
import { useApp } from '@/lib/store'
import { type Op, usesWorkspace } from './openapi'
import { type Call, pathOf, pretty } from './snippets'

export type Result = { status: number; text: string; ms: number }
export const STATUS: Record<number, string> = {
  200: 'OK',
  400: 'Petición no válida',
  401: 'No autenticado',
  403: 'Sin permiso',
  404: 'No existe',
  409: 'En conflicto',
  413: 'Demasiado grande',
  422: 'Error de validación',
  429: 'Demasiadas peticiones',
  500: 'Error del servidor',
  503: 'No disponible'
}

/** Lo escrito en la prueba. Vive en la página porque el código de ejemplo enseña lo mismo que se va a lanzar. */
export function useCall(op: Op) {
  const ws = useApp((s) => s.workspace)
  const own = usesWorkspace(op.path) ? ws : ''
  const blank = (): Omit<Call, 'workspace'> & { workspace?: string } => ({
    values: { ...(op.route.some((p) => p.name === 'ws') ? { ws } : {}), ...op.initial },
    body: op.body?.type === 'application/json' ? pretty(op.body.sample ?? {}, 40) : '',
    form: {}
  })
  const [written, setWritten] = useState(blank)
  // mientras nadie escriba otro, el workspace de la cabecera es el que está abierto
  const call: Call = { ...written, workspace: written.workspace ?? own }
  return {
    call,
    change: (part: Partial<Call>) => setWritten((c) => ({ ...c, ...part })),
    reset: () => setWritten(blank())
  }
}

export async function send(op: Op, call: Call, key: string, file: File | null): Promise<Result> {
  const headers: Record<string, string> = {}
  const token = readToken()
  if (key) headers['X-API-Key'] = key
  else if (token) headers.Authorization = `Bearer ${token}`
  if (call.workspace) headers['LIGHTRAG-WORKSPACE'] = call.workspace
  let body: BodyInit | undefined
  if (op.body?.type === 'application/json') {
    body = call.body.trim() || '{}'
    headers['Content-Type'] = 'application/json'
  } else if (op.body?.type.startsWith('multipart')) {
    const data = new FormData()
    if (file) data.append('file', file)
    body = data
  } else if (op.body) body = new URLSearchParams(Object.entries(call.form).filter(([, v]) => v))
  const query = new URLSearchParams(
    op.query.filter((p) => call.values[p.name]).map((p) => [p.name, call.values[p.name]])
  ).toString()
  const start = performance.now()
  const res = await fetch(`${apiPrefix}${pathOf(op, call.values)}${query ? `?${query}` : ''}`, {
    method: op.method,
    headers,
    body
  })
  let text = await res.text()
  try {
    text = pretty(JSON.parse(text), 40)
  } catch {
    /* no es un JSON: se enseña tal cual */
  }
  return { status: res.status, text, ms: performance.now() - start }
}
