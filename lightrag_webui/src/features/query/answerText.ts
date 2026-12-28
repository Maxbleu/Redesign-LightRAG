/** Lo que manda el modelo junto a la respuesta y no es la respuesta. */

/**
 * El texto sin las notas de un modelo que razona: LightRAG las manda delante, entre <think> y </think>.
 * Mientras no se cierran todavía no hay respuesta.
 */
export const withoutThinking = (text: string) =>
  text.replace(/^\s*<think>[\s\S]*?(<\/think>\s*|$)/, '')

const CITATION = /^\s*([-*]\s*)?(\[.*)?$/
const HEADING = /^#{1,6}\s*\**(References|Referencias)\b/i

/**
 * El texto sin la lista de referencias del final. LightRAG se la pide siempre al modelo, y debajo de la
 * respuesta ya sale la del servidor, que es la fiable.
 */
export function withoutReferences(text: string) {
  const lines = text.split('\n')
  let last = lines.length - 1
  while (last > 0 && CITATION.test(lines[last])) last--
  return HEADING.test(lines[last]) ? lines.slice(0, last).join('\n').trimEnd() : text
}
