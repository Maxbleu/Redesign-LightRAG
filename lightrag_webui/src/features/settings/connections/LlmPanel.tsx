import { Card, Switch } from '@/components/ui'
import { toast } from '@/lib/store'
import { SettingSwitch, SettingText, TestView } from '../form'
import { AWS_KEYS, llmKeys, optionKeys } from '../keys'
import { ModelFields, ProviderOptions } from '../ModelFields'
import { useSettingsForm } from '../useSettingsForm'
import { useTest } from '../useTest'
import { PanelButtons, PanelHead, type PanelProps, ScopeNote } from './Panel'

/** Con qué empiezan las variables de cada tarea que puede tener su propio modelo. */
const PREFIX: Record<string, string> = { keyword: 'KEYWORD', query: 'QUERY', vlm: 'VLM' }

/** El modelo de lenguaje principal, o el de una tarea, que si no se cambia hereda el principal. */
export function LlmPanel({
  role,
  scopeKey,
  scope,
  ws,
  conn,
  onClose,
  onChange
}: PanelProps & { role: string }) {
  const form = useSettingsForm(scopeKey)
  const isMain = role === 'llm'
  const prefix = isMain ? '' : `${PREFIX[role]}_`
  const own = [
    ...llmKeys(prefix),
    ...optionKeys(prefix),
    `${prefix}MAX_ASYNC_LLM`,
    `${prefix}LLM_TIMEOUT`
  ]
  const keys = [...own, ...AWS_KEYS, 'AZURE_OPENAI_API_VERSION', 'VLM_PROCESS_ENABLE']
  const inherits = !isMain && !form.text(`${prefix}LLM_BINDING`) && !form.text(`${prefix}LLM_MODEL`)
  // el modelo de visión solo cuenta si se analizan imágenes
  const active = role !== 'vlm' || form.bool('VLM_PROCESS_ENABLE')
  const fallback = isMain ? 'ollama' : form.text('LLM_BINDING') || 'ollama'
  const binding = form.text(`${prefix}LLM_BINDING`) || fallback
  const { result, testing, test, refused } = useTest(form, {
    id: role,
    ws,
    keys,
    secret: `${prefix}LLM_BINDING_API_KEY`,
    first: conn.last_test,
    after: onChange
  })
  const setInherit = (on: boolean) => {
    if (on) own.forEach((k) => form.set(k, null))
    else {
      form.set(`${prefix}LLM_BINDING`, fallback)
      form.set(`${prefix}LLM_MODEL`, form.text('LLM_MODEL'))
    }
  }
  const save = async () => {
    const r = await form.save(keys)
    if (!r) return
    if (r.error)
      toast({ kind: 'err', title: 'Guardado, pero el workspace no arranca', text: r.error })
    else toast({ kind: 'ok', title: 'Guardado', text: 'Se aplica a las operaciones nuevas.' })
    onChange()
  }
  if (!form.view) return <div className="muted small">{form.loadError || 'Cargando…'}</div>
  return (
    <>
      <PanelHead title={conn.title} conn={conn} onClose={onClose} />
      {role === 'vlm' && (
        <SettingSwitch
          form={form}
          name="VLM_PROCESS_ENABLE"
          label="Analizar las imágenes de Word y Markdown"
          desc="el modelo las describe y la descripción entra en el grafo; sin esto se ignoran"
        />
      )}
      {!isMain && active && (
        <Switch
          label="Usar el LLM principal"
          desc="Con esto activado, este rol hereda proveedor, modelo, clave y opciones del LLM principal."
          checked={inherits}
          onChange={setInherit}
        />
      )}
      {active && (isMain || !inherits) && (
        <>
          <Card title="Proveedor" p16>
            <ModelFields form={form} prefix={prefix} fallback={fallback} refused={refused} />
          </Card>
          <ProviderOptions form={form} prefix={prefix} binding={binding} />
          <Card title="Rendimiento" p16>
            <div className="fields" style={{ ['--min' as any]: '140px' }}>
              <SettingText
                form={form}
                name={`${prefix}MAX_ASYNC_LLM`}
                label="Llamadas simultáneas"
                placeholder={form.text('MAX_ASYNC_LLM') || '4'}
              />
              <SettingText
                form={form}
                name={`${prefix}LLM_TIMEOUT`}
                label="Tiempo de espera (s)"
                placeholder={form.text('LLM_TIMEOUT') || '240'}
              />
            </div>
          </Card>
        </>
      )}
      <TestView r={result} />
      <ScopeNote scope={scope} />
      <PanelButtons
        form={form}
        testing={testing}
        onTest={test}
        canSave={form.changed.some((k) => keys.includes(k))}
        onSave={save}
      />
    </>
  )
}
