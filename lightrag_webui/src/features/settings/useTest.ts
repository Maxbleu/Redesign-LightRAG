import { useState } from 'react'
import { api } from '@/lib/api'
import { errText } from '@/lib/errors'
import type { TestResult } from '@/lib/types'
import type { Form } from './useSettingsForm'

/** Prueba de una conexión con lo que hay escrito, aunque no esté guardado. `refused`: el proveedor no acepta la clave, hasta que se escribe otra. */
export function useTest(
  form: Form,
  {
    id,
    ws,
    keys,
    secret,
    first,
    after
  }: {
    id: string
    ws?: string
    keys: string[]
    secret: string
    first?: TestResult | null
    after?: () => void
  }
) {
  const [result, setResult] = useState<TestResult | null>(first || null)
  const [testing, setTesting] = useState(false)
  const [tried, setTried] = useState('{}')
  const written = JSON.stringify(form.payload([secret]))
  const test = async () => {
    setTesting(true)
    setTried(written)
    try {
      setResult(await api.testConnection(id, ws, form.payload(keys)))
      after?.()
    } catch (e) {
      setResult({ ok: false, error: errText(e) })
    } finally {
      setTesting(false)
    }
  }
  return { result, testing, test, refused: result?.status === 401 && written === tried }
}
