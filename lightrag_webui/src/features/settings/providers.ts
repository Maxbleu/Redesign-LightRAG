export const LLM_PROVIDERS = [
  { value: 'openai', label: 'OpenAI y compatibles (openai)' },
  { value: 'openai_responses', label: 'OpenAI Responses (openai_responses)' },
  { value: 'azure_openai', label: 'Azure OpenAI (azure_openai)' },
  { value: 'gemini', label: 'Gemini (gemini)' },
  { value: 'bedrock', label: 'AWS Bedrock (bedrock)' },
  { value: 'ollama', label: 'Ollama (ollama)' },
  { value: 'lollms', label: 'LoLLMs (lollms)' }
]
export const EMB_PROVIDERS = [
  { value: 'openai', label: 'OpenAI y compatibles (openai)' },
  { value: 'ollama', label: 'Ollama (ollama)' },
  { value: 'gemini', label: 'Gemini (gemini)' },
  { value: 'azure_openai', label: 'Azure OpenAI (azure_openai)' },
  { value: 'jina', label: 'Jina (jina)' },
  { value: 'voyageai', label: 'VoyageAI (voyageai)' },
  { value: 'bedrock', label: 'AWS Bedrock (bedrock)' },
  { value: 'lollms', label: 'LoLLMs (lollms)' }
]
/** No piden clave de API. */
export const KEYLESS = ['ollama', 'lollms', 'bedrock']
export const HOSTS: Record<string, string> = {
  openai: 'https://api.openai.com/v1',
  openai_responses: 'https://api.openai.com/v1',
  azure_openai: 'https://mi-recurso.openai.azure.com',
  gemini: 'https://generativelanguage.googleapis.com',
  ollama: 'http://localhost:11434',
  lollms: 'http://localhost:9600',
  jina: 'https://api.jina.ai/v1/embeddings',
  voyageai: 'https://api.voyageai.com/v1',
  cohere: 'https://api.cohere.com/v2/rerank',
  'jina-rerank': 'https://api.jina.ai/v1/rerank',
  // el SDK de AWS elige la dirección de la región
  bedrock: 'DEFAULT_BEDROCK_ENDPOINT',
  aliyun: 'https://dashscope.aliyuncs.com/api/v1/services/rerank/text-rerank/text-rerank'
}

const parsed = (raw: string): Record<string, unknown> => {
  try {
    return JSON.parse(raw || '{}') || {}
  } catch {
    return {}
  }
}

/** Cuánto razona Gemini: un nivel (Gemini 3) o un presupuesto de tokens (Gemini 2.5). Van dentro de un JSON que puede llevar más cosas. */
export const thinkingOf = (raw: string) => {
  const { thinking_level, thinking_budget } = parsed(raw)
  return {
    level: String(thinking_level ?? '').toLowerCase(),
    budget: String(thinking_budget ?? '')
  }
}
/** Google no admite los dos a la vez: poner uno quita el otro. */
export const withThinking = (
  raw: string,
  key: 'thinking_level' | 'thinking_budget',
  typed: string
) => {
  const next = { ...parsed(raw) }
  delete next.thinking_level
  delete next.thinking_budget
  const value = typed.trim()
  if (value) next[key] = /^-?\d+$/.test(value) ? Number(value) : value
  return Object.keys(next).length ? JSON.stringify(next) : ''
}
