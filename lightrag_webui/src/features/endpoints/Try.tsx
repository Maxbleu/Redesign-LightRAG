import { AlertTriangle, Check, Copy, Play } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  Button,
  Callout,
  ConfirmDialog,
  Field,
  Segmented,
  SelectInput,
  TextInput
} from '@/components/ui'
import { api } from '@/lib/api'
import { copyText } from '@/lib/clipboard'
import { errText } from '@/lib/errors'
import { useApp } from '@/lib/store'
import { type Result, send, STATUS, type useCall } from './call'
import { type Input, type Op, usesWorkspace } from './openapi'
import { type Call, type Language, snippet } from './snippets'

/** Una respuesta más larga se enseña cortada: el navegador se atasca pintándola. */
const SHOWN_CHARS = 20000

function ParamInput({
  param,
  value,
  onChange,
  missing
}: {
  param: Input
  value: string
  onChange: (v: string) => void
  missing: boolean
}) {
  const fallback = param.fallback === 'null' ? undefined : param.fallback
  if (param.options) {
    // Lo que coincide con el valor por defecto no se envía.
    const options = [
      ...(fallback || param.required ? [] : [{ value: '', label: 'Sin indicar' }]),
      ...param.options
    ]
    return (
      <SelectInput
        label={param.name}
        value={value || fallback || ''}
        onChange={(v) => onChange(v === fallback ? '' : v)}
        options={options}
      />
    )
  }
  return (
    <TextInput
      label={param.name}
      mono
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={param.short ? '' : 'full'}
      autoComplete="off"
      type={param.name === 'password' ? 'password' : 'text'}
      placeholder={fallback}
      error={missing ? 'Hace falta para llamar.' : null}
    />
  )
}

export function TryPanel({ op, call, change, reset }: { op: Op } & ReturnType<typeof useCall>) {
  const active = useApp((s) => s.workspace)
  const [workspaces, setWorkspaces] = useState<string[]>([])
  const [key, setKey] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [busy, setBusy] = useState(false)
  const [tried, setTried] = useState(false)
  const [asking, setAsking] = useState(false)
  const chooses = usesWorkspace(op.path)
  useEffect(() => {
    if (chooses)
      api
        .workspaces()
        .then((r) => setWorkspaces(r.workspaces.map((w) => w.id)))
        .catch(() => setWorkspaces([]))
  }, [chooses])

  const json = op.body?.type === 'application/json'
  const upload = op.body?.type.startsWith('multipart')
  const invalid =
    json && call.body.trim()
      ? (() => {
          try {
            JSON.parse(call.body)
            return false
          } catch {
            return true
          }
        })()
      : false
  const missing = (p: Input) => tried && !call.values[p.name]
  const ready = !invalid && op.route.every((p) => call.values[p.name]) && (!upload || file)
  const wipes = op.id === 'DELETE /documents'
  const destructive =
    op.method === 'DELETE' ||
    /\/(clear|cancel|cancel_pipeline|reembed|force_reset|merge)$/.test(op.path)
  const run = async () => {
    setBusy(true)
    try {
      setResult(await send(op, call, key.trim(), file))
      if (op.access === 'write' || op.access === 'session') useApp.getState().bump()
    } catch (e) {
      setResult({ status: 0, text: errText(e), ms: 0 })
    } finally {
      setBusy(false)
    }
  }
  const start = () => {
    setTried(true)
    if (ready) {
      if (wipes) setAsking(true)
      else run()
    }
  }
  const good = result && result.status >= 200 && result.status < 300
  return (
    <section aria-label="Probar el endpoint" className="card p16">
      <div>
        <h2 className="h2">Probar</h2>
        <p className="small muted" style={{ margin: '4px 0 0' }}>
          {op.access === 'public'
            ? 'Lanza la llamada contra este servicio.'
            : chooses
              ? 'Lanza la llamada contra el workspace elegido con tu sesión.'
              : 'Lanza la llamada con tu sesión.'}
        </p>
      </div>
      {destructive && (
        <Callout kind="err" title="Cambia o borra datos">
          La llamada se ejecuta de verdad
          {chooses ? ` sobre ${call.workspace || 'el workspace por defecto'}` : ''}.
        </Callout>
      )}
      <div className="fields try-fields">
        {(op.access === 'read' || op.access === 'write') && (
          <TextInput
            label="X-API-Key"
            mono
            className="full"
            type="password"
            autoComplete="off"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="Vacía: usa tu sesión"
          />
        )}
        {chooses && (
          <SelectInput
            label="LIGHTRAG-WORKSPACE"
            className="full"
            value={call.workspace}
            onChange={(workspace) => change({ workspace })}
            options={[...new Set([...workspaces, active, call.workspace])]
              .filter(Boolean)
              .map((w) => ({ value: w, label: w }))
              .concat({ value: '', label: 'Sin la cabecera' })}
          />
        )}
        {[...op.route, ...op.query].map((p) => (
          <ParamInput
            key={p.name}
            param={p}
            value={call.values[p.name] || ''}
            onChange={(v) => change({ values: { ...call.values, [p.name]: v } })}
            missing={missing(p) && op.route.includes(p)}
          />
        ))}
        {!json &&
          !upload &&
          op.body?.fields
            .filter((f) => f.required)
            .map((f) => (
              <ParamInput
                key={f.name}
                param={f}
                value={call.form[f.name] || ''}
                onChange={(v) => change({ form: { ...call.form, [f.name]: v } })}
                missing={false}
              />
            ))}
        {json && (
          <Field
            id="t-body"
            label="Cuerpo (JSON)"
            className="full"
            error={invalid ? 'No es un JSON válido.' : null}
          >
            <textarea
              id="t-body"
              className="textarea mono"
              rows={Math.min(16, Math.max(6, call.body.split('\n').length + 1))}
              spellCheck={false}
              aria-invalid={invalid || undefined}
              value={call.body}
              onChange={(e) => change({ body: e.target.value })}
            />
          </Field>
        )}
        {upload && (
          <Field
            id="t-file"
            label="file"
            className="full"
            error={tried && !file ? 'Elige un archivo.' : null}
          >
            <input
              id="t-file"
              type="file"
              className="input file"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
          </Field>
        )}
      </div>
      <div className="inline">
        <Button kind="pri" icon={<Play size={16} />} busy={busy} onClick={start}>
          Ejecutar
        </Button>
        <Button
          kind="ghost"
          onClick={() => {
            reset()
            setKey('')
            setFile(null)
            setResult(null)
            setTried(false)
          }}
        >
          Limpiar
        </Button>
      </div>
      {result && (
        <div className="stack g8" role="status">
          <div className="inline between">
            <h3 className="h3">Resultado</h3>
            <span className="inline small" style={{ gap: 6 }}>
              {good ? <Check size={14} /> : <AlertTriangle size={14} className="danger" />}
              <b className={good ? '' : 'danger'}>
                {result.status
                  ? `${result.status} ${STATUS[result.status] || ''}`
                  : 'Sin respuesta'}
              </b>
              {result.ms > 0 && (
                <span className="muted">
                  {result.ms < 100
                    ? `${Math.max(1, Math.round(result.ms))} ms`
                    : `${(result.ms / 1000).toFixed(2).replace('.', ',')} s`}
                </span>
              )}
            </span>
          </div>
          <pre className="code">
            {result.text.length > SHOWN_CHARS
              ? `${result.text.slice(0, SHOWN_CHARS)}\n…`
              : result.text || '(sin cuerpo)'}
          </pre>
        </div>
      )}
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        title={`Vaciar ${call.workspace || 'el workspace por defecto'}`}
        word={call.workspace || 'vaciar'}
        action="Borrar todo"
        onConfirm={run}
        text="Esta llamada borra todos los documentos del workspace, su grafo y sus vectores. No se puede deshacer."
      />
    </section>
  )
}

export function CodePanel({ op, call, base }: { op: Op; call: Call; base: string }) {
  const [language, setLanguage] = useState<Language>('curl')
  const code = snippet(language, op, call, base)
  return (
    <section aria-label="Código de ejemplo" className="card p16">
      <div className="inline between">
        <h2 className="h2">Código</h2>
        <Segmented<Language>
          label="Lenguaje del ejemplo"
          value={language}
          onChange={setLanguage}
          items={[
            { value: 'curl', label: 'cURL' },
            { value: 'n8n', label: 'n8n' },
            { value: 'python', label: 'Python' }
          ]}
        />
      </div>
      <pre className="code">{code}</pre>
      <div>
        <Button
          kind="out"
          icon={<Copy size={16} />}
          onClick={() => copyText(code, 'Código copiado')}
        >
          Copiar código
        </Button>
      </div>
    </section>
  )
}
