/** LightRAG une con `<SEP>` lo que dice cada fragmento sobre una misma entidad. */
export const SEP = '<SEP>'
export const paragraphs = (text: unknown) =>
  String(text ?? '')
    .split(SEP)
    .map((p) => p.trim())
    .filter(Boolean)

const NOT_A_SOURCE = new Set(['', 'UNKNOWN', 'unknown_source', 'manual_creation', 'custom_kg'])
/** De dónde sale una entidad: documentos o cargas, y cuántos fragmentos la mencionan. */
export function sources(props: Record<string, any>) {
  const list = (v: unknown) =>
    [
      ...new Set(
        String(v ?? '')
          .split(SEP)
          .map((s) => s.trim())
      )
    ].filter((s) => !NOT_A_SOURCE.has(s))
  const files = list(props.file_path)
  return {
    files,
    chunks: list(props.source_id).length,
    text: files.length
      ? `${files[0]}${files.length > 1 ? ` y ${files.length - 1} más` : ''}`
      : String(props.file_path || props.source_id).includes('manual_creation')
        ? 'Creada a mano'
        : '—'
  }
}
