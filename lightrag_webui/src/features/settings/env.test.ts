import { describe, expect, test } from 'bun:test'
import { parseEnv } from './env'

describe('importar un .env', () => {
  test('lee nombres y valores, con o sin export', () => {
    expect(parseEnv('LLM_MODEL=gpt-4o-mini\nexport EMBEDDING_DIM = 3072\r\nTOP_K=40')).toEqual({
      LLM_MODEL: 'gpt-4o-mini',
      EMBEDDING_DIM: '3072',
      TOP_K: '40'
    })
  })

  test('se queda con lo que hay entre comillas, almohadillas incluidas', () => {
    expect(parseEnv('A="con espacios # y almohadilla" # nota\nB=\'uno\'\nC="sin cerrar')).toEqual({
      A: 'con espacios # y almohadilla',
      B: 'uno',
      C: 'sin cerrar'
    })
  })

  test('sin comillas, un comentario detrás no es parte del valor, pero una almohadilla pegada sí', () => {
    expect(parseEnv('A=uno # nota\nB=sk-a#b\nC= # vacío\nD=')).toEqual({
      A: 'uno',
      B: 'sk-a#b',
      C: '',
      D: ''
    })
  })

  test('salta comentarios, líneas vacías y lo que no es una variable', () => {
    expect(parseEnv('# LLM_MODEL=x\n\n   \nhola\n1A=2')).toEqual({})
  })
})
