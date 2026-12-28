import { describe, expect, test } from 'bun:test'
import { secondsFromNow, tokenFor } from '@/test/session'
import { isExpired, readClaims } from './token'

describe('lectura del token', () => {
  test('dice quién es, también con acentos y eñes', () => {
    for (const sub of ['ana', 'Íñigo Peña', '佐藤']) {
      expect(readClaims(tokenFor({ sub, role: 'user' }))).toMatchObject({ sub, role: 'user' })
    }
  })

  test('uno roto no dice nada, pero tampoco rompe la página', () => {
    for (const token of [
      '',
      'abc',
      'a.b',
      'a.%%%.c',
      `a.${btoa('no es JSON')}.c`,
      `a.${btoa('7')}.c`
    ]) {
      expect(readClaims(token)).toBeNull()
    }
  })

  test('caduca a su hora, y sin hora se da por caducado', () => {
    expect(isExpired({ exp: secondsFromNow(60) })).toBe(false)
    expect(isExpired({ exp: secondsFromNow(-1) })).toBe(true)
    expect(isExpired({})).toBe(true)
  })
})
