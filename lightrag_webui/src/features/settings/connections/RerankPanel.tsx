import { Card } from '@/components/ui'
import { toast } from '@/lib/store'
import { ProviderSelect, SettingSecret, SettingSwitch, SettingText, TestView } from '../form'
import { HOSTS } from '../providers'
import { useSettingsForm } from '../useSettingsForm'
import { useTest } from '../useTest'
import { PanelButtons, PanelHead, type PanelProps, ScopeNote } from './Panel'

const KEYS = [
  'RERANK_BINDING',
  'RERANK_MODEL',
  'RERANK_BINDING_HOST',
  'RERANK_BINDING_API_KEY',
  'RERANK_BY_DEFAULT',
  'MIN_RERANK_SCORE',
  'RERANK_TIMEOUT'
]
const PROVIDERS = [
  { value: 'null', label: 'Ninguno' },
  { value: 'cohere', label: 'Cohere' },
  { value: 'jina', label: 'Jina' },
  { value: 'aliyun', label: 'Aliyun' }
]
const hostOf = (provider: string) => HOSTS[provider === 'jina' ? 'jina-rerank' : provider]

export function RerankPanel({ scopeKey, scope, ws, conn, onClose, onChange }: PanelProps) {
  const form = useSettingsForm(scopeKey)
  const binding = form.text('RERANK_BINDING') || 'null'
  const { result, testing, test, refused } = useTest(form, {
    id: 'rerank',
    ws,
    keys: KEYS,
    secret: 'RERANK_BINDING_API_KEY',
    first: conn.last_test,
    after: onChange
  })
  const save = async () => {
    const r = await form.save(KEYS)
    if (!r) return
    toast({
      kind: r.error ? 'err' : 'ok',
      title: r.error ? 'Guardado, pero el workspace no arranca' : 'Guardado',
      text: r.error || 'Se aplica a las consultas nuevas.'
    })
    onChange()
  }
  if (!form.view) return <div className="muted small">{form.loadError || 'Cargando…'}</div>
  return (
    <>
      <PanelHead title="Reranker" conn={conn} onClose={onClose} />
      <Card title="Proveedor" p16>
        <ProviderSelect
          form={form}
          options={PROVIDERS}
          fallback="null"
          host={hostOf}
          keys={{
            binding: 'RERANK_BINDING',
            host: 'RERANK_BINDING_HOST',
            secret: 'RERANK_BINDING_API_KEY',
            model: 'RERANK_MODEL'
          }}
        />
        {binding !== 'null' && (
          <>
            <SettingText
              form={form}
              name="RERANK_BINDING_HOST"
              label="URL base"
              placeholder={hostOf(binding)}
            />
            <SettingSecret
              form={form}
              name="RERANK_BINDING_API_KEY"
              label="Clave de API"
              refused={refused}
            />
            <SettingText
              form={form}
              name="RERANK_MODEL"
              label="Modelo"
              placeholder={
                binding === 'cohere'
                  ? 'rerank-v3.5'
                  : binding === 'jina'
                    ? 'jina-reranker-v2-base-multilingual'
                    : 'gte-rerank-v2'
              }
            />
          </>
        )}
      </Card>
      {binding !== 'null' && (
        <Card title="Comportamiento" p16>
          <SettingSwitch
            form={form}
            name="RERANK_BY_DEFAULT"
            label="Reordenar por defecto"
            fallback
          />
          <div className="fields" style={{ ['--min' as any]: '140px' }}>
            <SettingText
              form={form}
              name="MIN_RERANK_SCORE"
              label="Puntuación mínima"
              placeholder="0.0"
            />
            <SettingText
              form={form}
              name="RERANK_TIMEOUT"
              label="Tiempo de espera (s)"
              placeholder="30"
            />
          </div>
        </Card>
      )}
      <TestView r={result} />
      {result && !result.ok && (
        <p className="small muted" style={{ margin: 0 }}>
          Con el reranker en error, las consultas siguen funcionando sin reordenar.
        </p>
      )}
      <ScopeNote scope={scope} />
      <PanelButtons
        form={form}
        testing={testing}
        onTest={binding === 'null' ? undefined : test}
        canSave={form.changed.length > 0}
        onSave={save}
      />
    </>
  )
}
