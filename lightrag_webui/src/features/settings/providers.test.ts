import { describe, expect, test } from 'bun:test'
import { thinkingOf, withThinking } from './providers'

describe('cuánto razona Gemini', () => {
  test('el presupuesto se escribe como un número dentro del JSON', () => {
    expect(withThinking('', 'thinking_budget', '1024')).toBe('{"thinking_budget":1024}')
    expect(withThinking('', 'thinking_budget', '-1')).toBe('{"thinking_budget":-1}')
    expect(thinkingOf('{"thinking_budget":0}').budget).toBe('0')
  })
  test('Google no admite nivel y presupuesto a la vez: poner uno quita el otro', () => {
    expect(withThinking('{"thinking_budget":1024}', 'thinking_level', 'low')).toBe(
      '{"thinking_level":"low"}'
    )
    expect(withThinking('{"thinking_level":"low"}', 'thinking_budget', '0')).toBe(
      '{"thinking_budget":0}'
    )
  })
  test('conserva lo demás y desaparece al vaciarlo', () => {
    expect(
      withThinking('{"include_thoughts":true,"thinking_budget":9}', 'thinking_budget', '')
    ).toBe('{"include_thoughts":true}')
    expect(withThinking('{"thinking_level":"HIGH"}', 'thinking_level', '')).toBe('')
    expect(thinkingOf('{"thinking_level":"HIGH"}').level).toBe('high')
  })
  test('lo que no es un número se queda como está, para que el servidor diga por qué no vale', () => {
    expect(thinkingOf(withThinking('', 'thinking_budget', '-')).budget).toBe('-')
    expect(thinkingOf('roto').budget).toBe('')
  })
})
