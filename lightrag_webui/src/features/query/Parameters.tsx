import { Card, Field, SelectInput, Slider, Switch, TextInput } from '@/components/ui'
import type { QueryOptions } from './options'

/** Parámetros de LightRAG para la próxima pregunta, con el nombre que tienen en la API. */
export function Parameters({
  options,
  set
}: {
  options: QueryOptions
  set: (part: Partial<QueryOptions>) => void
}) {
  return (
    <>
      <Card title="Recuperación" p16>
        <Slider
          id="o-topk"
          label="top_k"
          hint="Entidades (local) o relaciones (global)."
          value={options.top_k}
          min={5}
          max={200}
          step={5}
          onChange={(v) => set({ top_k: v })}
        />
        <Slider
          id="o-ctopk"
          label="chunk_top_k"
          value={options.chunk_top_k}
          min={1}
          max={100}
          step={1}
          onChange={(v) => set({ chunk_top_k: v })}
        />
        <Slider
          id="o-ent"
          label="max_entity_tokens"
          value={options.max_entity_tokens}
          min={1000}
          max={30000}
          step={500}
          onChange={(v) => set({ max_entity_tokens: v })}
        />
        <Slider
          id="o-rel"
          label="max_relation_tokens"
          value={options.max_relation_tokens}
          min={1000}
          max={30000}
          step={500}
          onChange={(v) => set({ max_relation_tokens: v })}
        />
        <Slider
          id="o-tot"
          label="max_total_tokens"
          value={options.max_total_tokens}
          min={4000}
          max={128000}
          step={1000}
          onChange={(v) => set({ max_total_tokens: v })}
        />
      </Card>
      <Card title="Respuesta" p16>
        <SelectInput
          label="Formato"
          hint="response_type"
          value={options.response_type}
          onChange={(v) => set({ response_type: v })}
          options={['Multiple Paragraphs', 'Single Paragraph', 'Bullet Points']}
        />
        <Switch
          label="Reranker"
          checked={options.enable_rerank}
          onChange={(v) => set({ enable_rerank: v })}
        />
        <Switch
          label="Incluir referencias"
          checked={options.include_references}
          onChange={(v) => set({ include_references: v })}
        />
        <Switch
          label="Solo contexto, sin respuesta"
          checked={options.only_need_context}
          onChange={(v) => set({ only_need_context: v })}
        />
        <Switch
          label="Respuesta en streaming"
          checked={options.stream}
          onChange={(v) => set({ stream: v })}
        />
        <Field id="o-up" label="Instrucciones extra (user_prompt)">
          <textarea
            id="o-up"
            className="textarea"
            rows={3}
            value={options.user_prompt}
            onChange={(e) => set({ user_prompt: e.target.value })}
            placeholder="Ej.: responde siempre en español y cita las fuentes."
          />
        </Field>
        <TextInput
          label="Palabras clave de alto nivel"
          hint="hl_keywords, separadas por comas. Vacío: las extrae el LLM."
          value={options.hl}
          onChange={(e) => set({ hl: e.target.value })}
        />
        <TextInput
          label="Palabras clave de bajo nivel"
          hint="ll_keywords, separadas por comas. Vacío: las extrae el LLM."
          value={options.ll}
          onChange={(e) => set({ ll: e.target.value })}
        />
      </Card>
    </>
  )
}
