import { beforeEach, describe, expect, setSystemTime, test } from 'bun:test'
import { toast, useApp } from './store'

const titles = () => useApp.getState().toasts.map((t) => t.title)

describe('avisos', () => {
  beforeEach(() => {
    setSystemTime()
    useApp.setState({ toasts: [] })
  })

  test('al cambiar de página se van los errores ya vistos', () => {
    toast({ kind: 'err', title: 'viejo' })
    setSystemTime(new Date(Date.now() + 5000))
    toast({ kind: 'err', title: 'recién salido' })
    toast({ kind: 'ok', title: 'guardado' })
    useApp.getState().dismissSeen()
    expect(titles()).toEqual(['recién salido', 'guardado'])
  })

  test('otro aviso quita el que ofrecía reintentar', () => {
    toast({ kind: 'err', title: 'no se guardó', retry: () => {} })
    toast({ kind: 'ok', title: 'guardado' })
    expect(titles()).toEqual(['guardado'])
  })
})
