import { type InputHTMLAttributes, type ReactNode, useId } from 'react'
import { AlertTriangle, ChevronDown } from 'lucide-react'

export function Field({
  id,
  label,
  hint,
  error,
  children,
  className = ''
}: {
  id?: string
  label: ReactNode
  hint?: ReactNode
  error?: string | null
  children: ReactNode
  className?: string
}) {
  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {error && (
        <div className="hint wrong">
          <AlertTriangle size={14} />
          {error}
        </div>
      )}
      {hint && <div className="hint">{hint}</div>}
    </div>
  )
}

export function TextInput({
  id,
  label,
  hint,
  error,
  mono,
  className,
  ...rest
}: {
  id?: string
  label: ReactNode
  hint?: ReactNode
  error?: string | null
  mono?: boolean
} & InputHTMLAttributes<HTMLInputElement>) {
  const auto = useId()
  const fid = id || auto
  return (
    <Field id={fid} label={label} hint={hint} error={error} className={className}>
      <input
        id={fid}
        className={`input ${mono ? 'mono' : ''}`}
        aria-invalid={error ? true : undefined}
        {...rest}
      />
    </Field>
  )
}

export function SelectInput({
  id,
  label,
  hint,
  error,
  options,
  value,
  onChange,
  className,
  disabled
}: {
  id?: string
  label: ReactNode
  hint?: ReactNode
  error?: string | null
  options: (string | { value: string; label: string })[]
  value: string
  onChange: (v: string) => void
  className?: string
  disabled?: boolean
}) {
  const auto = useId()
  const fid = id || auto
  return (
    <Field id={fid} label={label} hint={hint} error={error} className={className}>
      <div className="select">
        <select
          id={fid}
          aria-invalid={error ? true : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
        >
          {options.map((o) =>
            typeof o === 'string' ? (
              <option key={o} value={o}>
                {o || '—'}
              </option>
            ) : (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            )
          )}
        </select>
        <span className="chev">
          <ChevronDown size={16} />
        </span>
      </div>
    </Field>
  )
}

export function Switch({
  checked,
  onChange,
  label,
  desc,
  disabled
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: ReactNode
  desc?: ReactNode
  disabled?: boolean
}) {
  const id = useId()
  return (
    <div className="switch-row">
      <div style={{ minWidth: 0 }}>
        <label htmlFor={id}>{label}</label>
        {desc && (
          <div className="hint" style={{ marginTop: 2 }}>
            {desc}
          </div>
        )}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        className="switch"
        disabled={disabled}
        onClick={() => onChange(!checked)}
      />
    </div>
  )
}

/** Deslizador con su valor a la vista. */
export function Slider({
  id,
  label,
  title,
  hint,
  value,
  min,
  max,
  step,
  onChange,
  format = String,
  mono,
  disabled
}: {
  id: string
  label: string
  title?: string
  hint?: ReactNode
  value: number
  min: number
  max: number
  step: number
  onChange: (v: number) => void
  format?: (v: number) => string
  mono?: boolean
  disabled?: boolean
}) {
  return (
    <div className="field slider" style={disabled ? { opacity: 0.5 } : undefined} title={title}>
      <div className="inline between base">
        <label htmlFor={id} className={mono ? 'mono' : ''}>
          {label}
        </label>
        <span className="mono">{format(value)}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={format(value)}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      {hint && <div className="hint">{hint}</div>}
    </div>
  )
}

export function Segmented<T extends string>({
  items,
  value,
  onChange,
  label
}: {
  items: { value: T; label: ReactNode; n?: number }[]
  value: T
  onChange: (v: T) => void
  label: string
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {items.map((it) => (
        <button
          key={it.value}
          type="button"
          aria-pressed={it.value === value}
          onClick={() => onChange(it.value)}
        >
          {it.label}
          {it.n !== undefined && <span className="n">{it.n}</span>}
        </button>
      ))}
    </div>
  )
}
