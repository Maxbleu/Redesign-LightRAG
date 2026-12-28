/** Lo que se enseña de un fallo: las palabras del servidor, sin código, ruta ni texto técnico. */

type Failure = {
  status?: number
  code?: string
  message?: string
  data?: any
  response?: { status?: number; data?: any }
}

/** Frases de LightRAG que se pueden provocar desde la interfaz, en español. */
const KNOWN: [RegExp, (m: RegExpMatchArray) => string][] = [
  [
    /^Pipeline is at capacity/,
    () => 'La cola de documentos está llena. Vuelve a probar cuando termine alguno.'
  ],
  [
    /^Pipeline is fenced|^Cannot determine how many/,
    () => 'La cola de documentos necesita recuperarse. Reinicia el servicio y vuelve a probar.'
  ],
  [
    /pipeline is busy|pipeline is not idle|scan is (in progress|classifying)|manual retry|document queue|scan jobs are in flight/i,
    () => 'El pipeline está trabajando. Espera a que termine o cancélalo en Estado.'
  ],
  [/entity '(.+?)' does not exist/i, (m) => `«${m[1]}» ya no existe.`],
  [/entity '(.+?)' already exists/i, (m) => `Ya existe una entidad llamada «${m[1]}».`],
  [/^Unsupported file type/, () => 'Formato no admitido.'],
  [/^(Invalid|Unsafe) filename|^Filename/, () => 'El nombre del archivo no es válido.']
]

const statusOf = (e: Failure) => e.status ?? e.response?.status

/** El cuerpo de la respuesta del servidor, venga del cliente común o de axios. */
const detailOf = (e: Failure) => (e.data ?? e.response?.data)?.detail

export const failedWith = (e: unknown, status: number) => statusOf((e || {}) as Failure) === status

/** Valores que el servidor ha rechazado, por campo. */
export const fieldErrors = (e: unknown): Record<string, string> => {
  const errors = detailOf((e || {}) as Failure)?.errors
  return errors && typeof errors === 'object' ? errors : {}
}

/** Una entidad o un documento con el mismo nombre. */
export const alreadyExists = (e: unknown) =>
  /already (exists|contains)/i.test(String(detailOf((e || {}) as Failure) ?? ''))

const inSpanish = (text: string) => {
  for (const [said, answer] of KNOWN) {
    const found = text.match(said)
    if (found) return answer(found)
  }
  return text
}

export const errText = (e: unknown): string => {
  const failure = (e || {}) as Failure
  const detail = detailOf(failure)
  if (typeof detail === 'string' && detail) return inSpanish(detail)
  if (Array.isArray(detail))
    return detail.map((d) => `${d.loc?.at(-1) ?? 'Petición'}: ${d.msg}`).join(' · ')
  if (detail?.message)
    return [
      detail.message,
      Object.entries(detail.errors || {})
        .map(([field, why]) => `${field} ${why}`)
        .join(' · ')
    ]
      .filter(Boolean)
      .join(': ')
  const status = statusOf(failure)
  if (status === 401) return 'La sesión ha caducado. Vuelve a entrar para continuar.'
  if (status)
    return status >= 500
      ? `El servidor ha fallado (${status}). Vuelve a probar en un momento.`
      : `El servidor no acepta la petición (${status}).`
  const message = failure.message || String(e)
  if (failure.code === 'ECONNABORTED') return 'El servidor tarda demasiado en responder.'
  if (failure.code === 'ERR_NETWORK' || /failed to fetch|networkerror|load failed/i.test(message))
    return 'El servidor no responde. Vuelve a probar en un momento.'
  return message
}
