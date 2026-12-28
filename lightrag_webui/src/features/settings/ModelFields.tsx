import { Card, FieldName, SelectInput, TextInput } from '@/components/ui'
import { ProviderSelect, SettingSecret, SettingSelect, SettingText } from './form'
import { EMB_PROVIDERS, HOSTS, KEYLESS, LLM_PROVIDERS, thinkingOf, withThinking } from './providers'
import { fieldError, type Form } from './useSettingsForm'
/** Campos de un modelo de lenguaje, según su proveedor. Con prefijo son los de una tarea; sin él, los del LLM principal. */

export function ModelFields({
  form,
  prefix,
  fallback,
  refused
}: {
  form: Form
  prefix: string
  fallback: string
  refused: boolean
}) {
  const binding = form.text(`${prefix}LLM_BINDING`) || fallback
  const bedrock = binding === 'bedrock'
  return (
    <>
      <ProviderSelect
        form={form}
        options={LLM_PROVIDERS}
        fallback={fallback}
        host={(v) => HOSTS[v]}
        keys={{
          binding: `${prefix}LLM_BINDING`,
          host: `${prefix}LLM_BINDING_HOST`,
          secret: `${prefix}LLM_BINDING_API_KEY`,
          model: `${prefix}LLM_MODEL`
        }}
      />
      {!bedrock && (
        <SettingText
          form={form}
          name={`${prefix}LLM_BINDING_HOST`}
          label={
            binding === 'azure_openai'
              ? 'Endpoint'
              : binding === 'gemini'
                ? 'URL base (opcional)'
                : 'URL base'
          }
          placeholder={HOSTS[binding]}
        />
      )}
      {!bedrock && (
        <SettingSecret
          form={form}
          name={`${prefix}LLM_BINDING_API_KEY`}
          label={KEYLESS.includes(binding) ? 'Clave de API (opcional)' : 'Clave de API'}
          refused={refused}
        />
      )}
      <SettingText
        form={form}
        name={`${prefix}LLM_MODEL`}
        label={
          binding === 'azure_openai'
            ? 'Nombre del despliegue'
            : bedrock
              ? 'Identificador del modelo'
              : 'Modelo'
        }
        placeholder={
          binding === 'ollama'
            ? 'qwen3:8b'
            : bedrock
              ? 'us.amazon.nova-pro-v1:0'
              : binding === 'gemini'
                ? 'gemini-3.8-flash'
                : 'gpt-4o-mini'
        }
      />
    </>
  )
}

const EMBEDDING_MODELS: Record<string, string> = {
  ollama: 'bge-m3:latest',
  gemini: 'gemini-embedding-001',
  jina: 'jina-embeddings-v4',
  voyageai: 'voyage-3.5',
  bedrock: 'amazon.titan-embed-text-v2:0'
}

export function EmbeddingFields({ form, refused }: { form: Form; refused: boolean }) {
  const binding = form.text('EMBEDDING_BINDING') || 'ollama'
  const bedrock = binding === 'bedrock'
  // con el proveedor del LLM principal y sin dirección propia, usan la suya
  const shared = binding === (form.text('LLM_BINDING') || 'ollama') && form.text('LLM_BINDING_HOST')
  return (
    <>
      <ProviderSelect
        form={form}
        options={EMB_PROVIDERS}
        fallback="ollama"
        host={(v) => HOSTS[v]}
        keys={{
          binding: 'EMBEDDING_BINDING',
          host: 'EMBEDDING_BINDING_HOST',
          secret: 'EMBEDDING_BINDING_API_KEY',
          model: 'EMBEDDING_MODEL'
        }}
      />
      {bedrock ? (
        <AwsFields form={form} />
      ) : (
        <>
          <SettingText
            form={form}
            name="EMBEDDING_BINDING_HOST"
            label="URL base"
            placeholder={shared || HOSTS[binding]}
          />
          <SettingSecret
            form={form}
            name="EMBEDDING_BINDING_API_KEY"
            label={KEYLESS.includes(binding) ? 'Clave de API (opcional)' : 'Clave de API'}
            refused={refused}
          />
        </>
      )}
      <SettingText
        form={form}
        name="EMBEDDING_MODEL"
        label="Modelo"
        placeholder={EMBEDDING_MODELS[binding] || 'text-embedding-3-large'}
      />
    </>
  )
}

/** Bedrock usa las mismas credenciales en todos sus modelos. */
export function AwsFields({ form }: { form: Form }) {
  return (
    <>
      <SettingText form={form} name="AWS_REGION" label="Región" placeholder="us-west-2" />
      <SettingSecret form={form} name="AWS_ACCESS_KEY_ID" label="Access key ID" />
      <SettingSecret form={form} name="AWS_SECRET_ACCESS_KEY" label="Secret access key" />
    </>
  )
}

export function AwsCard({ form }: { form: Form }) {
  return (
    <Card
      title="Credenciales de AWS"
      desc="Valen para todos los modelos de Bedrock. Sin claves se usa la cadena de credenciales de AWS del entorno."
      p16
    >
      <AwsFields form={form} />
    </Card>
  )
}

const EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'].map((v) => ({
  value: v,
  label: v
}))
const LEVELS = ['minimal', 'low', 'medium', 'high'].map((v) => ({ value: v, label: v }))
const THINK = [
  { value: 'true', label: 'Sí' },
  { value: 'false', label: 'No' },
  { value: 'low', label: 'Sí, poco (low)' },
  { value: 'medium', label: 'Sí, medio (medium)' },
  { value: 'high', label: 'Sí, mucho (high)' }
]

/** Lo que solo entiende cada proveedor. Una tarea con el proveedor del LLM principal hereda lo que deje vacío; con otro, no. */
export function ProviderOptions({
  form,
  prefix,
  binding
}: {
  form: Form
  prefix: string
  binding: string
}) {
  const inherits = !!prefix && binding === (form.text('LLM_BINDING') || 'ollama')
  const none = (k: string) => (inherits && form.text(k)) || 'Sin definir'
  const empty = (label: string) => ({
    value: '',
    label: inherits ? 'Como el LLM principal' : label
  })
  const desc = inherits ? 'Lo que dejes vacío se toma del LLM principal.' : undefined
  if (binding === 'bedrock') return <AwsCard form={form} />
  if (binding === 'ollama') {
    // el que pide el servidor si nadie lo dice (schema.ollama_context)
    const context = Math.max(32768, (Number(form.text('MAX_TOTAL_TOKENS')) || 0) + 2000)
    return (
      <Card title="Opciones de Ollama" desc={desc} p16>
        <div className="fields" style={{ ['--min' as any]: '150px' }}>
          <SettingText
            form={form}
            name={`${prefix}OLLAMA_LLM_NUM_CTX`}
            label="Contexto (num_ctx)"
            placeholder={(inherits && form.text('OLLAMA_LLM_NUM_CTX')) || String(context)}
            hint="con menos, Ollama corta el texto que recibe"
          />
          <SettingText
            form={form}
            name={`${prefix}OLLAMA_LLM_NUM_PREDICT`}
            label="Tokens a generar"
            placeholder={none('OLLAMA_LLM_NUM_PREDICT')}
          />
        </div>
        <SettingSelect
          form={form}
          name={`${prefix}OLLAMA_LLM_THINK`}
          label="Pensar antes de responder"
          options={[empty('Lo que decida el modelo'), ...THINK]}
          hint="solo en modelos que lo admiten; si la extracción sale vacía, elige No"
        />
      </Card>
    )
  }
  if (binding === 'gemini') {
    const k = `${prefix}GEMINI_LLM_THINKING_CONFIG`
    const own = thinkingOf(form.text(k))
    const main = thinkingOf(inherits ? form.text('GEMINI_LLM_THINKING_CONFIG') : '')
    const think = (key: 'thinking_level' | 'thinking_budget') => (v: string) =>
      form.set(k, withThinking(form.text(k), key, v))
    return (
      <Card title="Opciones de Gemini" desc={desc} p16>
        <div className="fields">
          <SelectInput
            label="Nivel de razonamiento"
            value={own.level}
            onChange={think('thinking_level')}
            options={[empty('Lo que decida el modelo'), ...LEVELS]}
            hint="Gemini 3 y posteriores"
          />
          <TextInput
            label="Presupuesto de razonamiento"
            mono
            inputMode="numeric"
            value={own.budget}
            placeholder={main.budget || 'Sin definir'}
            error={fieldError(form, k)}
            onChange={(e) => think('thinking_budget')(e.target.value)}
            hint="Gemini 2.5 · en tokens; −1, los que quiera"
          />
        </div>
        <p className="hint" style={{ margin: 0 }}>
          <FieldName>{k}</FieldName> · uno de los dos: al poner uno se quita el otro.
        </p>
        <SettingText
          form={form}
          name={`${prefix}GEMINI_LLM_MAX_OUTPUT_TOKENS`}
          label="Máx. tokens de salida"
          placeholder={none('GEMINI_LLM_MAX_OUTPUT_TOKENS')}
        />
      </Card>
    )
  }
  if (!['openai', 'azure_openai', 'openai_responses'].includes(binding)) return null
  const [tokens, effort] =
    binding === 'openai_responses'
      ? ['OPENAI_RESPONSES_LLM_MAX_OUTPUT_TOKENS', 'OPENAI_RESPONSES_LLM_REASONING_EFFORT']
      : ['OPENAI_LLM_MAX_COMPLETION_TOKENS', 'OPENAI_LLM_REASONING_EFFORT']
  return (
    <Card title="Opciones de OpenAI" desc={desc} p16>
      <div className="fields" style={{ ['--min' as any]: '150px' }}>
        <SettingText
          form={form}
          name={prefix + tokens}
          label="Máx. tokens de salida"
          placeholder={none(tokens)}
        />
        <SettingSelect
          form={form}
          name={prefix + effort}
          label="Esfuerzo de razonamiento"
          options={[empty('Sin definir'), ...EFFORTS]}
          hint={prefix ? undefined : 'cada modelo admite los suyos; low abarata la extracción'}
        />
      </div>
      {binding === 'azure_openai' && (
        <SettingText
          form={form}
          name="AZURE_OPENAI_API_VERSION"
          label="Versión de la API"
          placeholder="2024-08-01-preview"
          hint={prefix ? 'la misma en todos' : undefined}
        />
      )}
    </Card>
  )
}
