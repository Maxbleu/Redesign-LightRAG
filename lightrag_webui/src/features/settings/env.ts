/** Lee un archivo .env: una variable por línea, con o sin «export», con comillas o con un comentario detrás. */
export function parseEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of text.split(/\r?\n/)) {
    const [, name, raw] = line.match(/^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=\s*(.*)$/) || []
    if (!name) continue
    const quote = raw[0] === '"' || raw[0] === "'" ? raw[0] : null
    const end = quote ? raw.indexOf(quote, 1) : -1
    out[name] = quote
      ? raw.slice(1, end > 0 ? end : undefined)
      : raw.replace(/(^|\s+)#.*$/, '').trim()
  }
  return out
}
