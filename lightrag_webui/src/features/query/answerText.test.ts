import { describe, expect, test } from 'bun:test'
import { withoutReferences, withoutThinking } from './answerText'

const answer = 'Ganó **Nico Rosberg** en 2013 [1].'

describe('las notas de un modelo que razona', () => {
  test('no son parte de la respuesta', () => {
    expect(withoutThinking(`<think>Miro el grafo.\n\nEs Rosberg.</think>\n\n${answer}`)).toBe(
      answer
    )
  })

  test('mientras razona no hay nada que enseñar', () => {
    expect(withoutThinking('<think>')).toBe('')
    expect(withoutThinking('<think>Miro el grafo.\n\nEs')).toBe('')
  })

  test('una respuesta sin notas queda igual', () => {
    const quoted = `${answer} Usa \`<think>\` para razonar.`
    for (const text of ['', answer, quoted]) expect(withoutThinking(text)).toBe(text)
  })
})

describe('la lista de referencias del modelo', () => {
  test('se quita, también mientras se escribe', () => {
    for (const list of [
      '### References\n\n- [1] a.md\n- [2] b.csv\n',
      '### **Referencias**\n[1] a.md',
      '### References',
      '### References\n\n- [1'
    ])
      expect(withoutReferences(`${answer}\n\n${list}`)).toBe(answer)
    expect(withoutReferences('### References\n- [1] a.md')).toBe('')
  })

  test('lo demás no se toca', () => {
    for (const text of [
      '',
      answer,
      `${answer}\n\n- [1] a.md`,
      '## Referencias\n\nEl libro cita tres fuentes.\n\n- [1] a.md',
      '### References\n\n- [1] a.md\n\nY esto va después.'
    ])
      expect(withoutReferences(text)).toBe(text)
  })
})
