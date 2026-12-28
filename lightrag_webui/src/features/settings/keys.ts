/** Nombres de las variables de LightRAG que van juntas en un formulario. `p` es el prefijo de la tarea: KEYWORD_, QUERY_, VLM_. */
export const AWS_KEYS = ['AWS_REGION', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY']
export const llmKeys = (prefix: string) => [
  `${prefix}LLM_BINDING`,
  `${prefix}LLM_BINDING_HOST`,
  `${prefix}LLM_BINDING_API_KEY`,
  `${prefix}LLM_MODEL`
]
export const optionKeys = (prefix: string) =>
  [
    'OPENAI_LLM_MAX_COMPLETION_TOKENS',
    'OPENAI_LLM_REASONING_EFFORT',
    'OPENAI_RESPONSES_LLM_MAX_OUTPUT_TOKENS',
    'OPENAI_RESPONSES_LLM_REASONING_EFFORT',
    'OLLAMA_LLM_NUM_CTX',
    'OLLAMA_LLM_NUM_PREDICT',
    'OLLAMA_LLM_THINK',
    'GEMINI_LLM_MAX_OUTPUT_TOKENS',
    'GEMINI_LLM_THINKING_CONFIG'
  ].map((k) => prefix + k)
