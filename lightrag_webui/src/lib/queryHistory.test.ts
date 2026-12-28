import { beforeEach, describe, expect, test } from 'bun:test'
import { addToHistory, clearHistory, readHistory } from './queryHistory'

const ask = (q: string, mode = 'mix') => ({ q, mode, at: 0 })
const questions = (ws: string) => readHistory(ws).map((past) => past.q)

describe('preguntas recientes', () => {
  beforeEach(() => localStorage.clear())

  test('la última va primero, y repetirla no la duplica', () => {
    addToHistory('F1DB', ask('¿Quién ganó en Mónaco?'))
    addToHistory('F1DB', ask('¿Quién ganó en Monza?'))
    addToHistory('F1DB', ask('¿Quién ganó en Mónaco?'))
    expect(questions('F1DB')).toEqual(['¿Quién ganó en Mónaco?', '¿Quién ganó en Monza?'])
  })

  test('la misma pregunta en otro modo es otra consulta', () => {
    addToHistory('F1DB', ask('Mónaco', 'mix'))
    addToHistory('F1DB', ask('Mónaco', 'local'))
    expect(readHistory('F1DB')).toHaveLength(2)
  })

  test('se guardan veinte por workspace', () => {
    for (let i = 1; i <= 25; i++) addToHistory('F1DB', ask(`Pregunta ${i}`))
    expect(questions('F1DB')).toHaveLength(20)
    expect(questions('F1DB')[0]).toBe('Pregunta 25')
    expect(questions('otro')).toEqual([])
  })

  test('al vaciarlas se van las de todos los workspaces y nada más', () => {
    localStorage.setItem('GR-GRAPH-VIEW', '{}')
    addToHistory('F1DB', ask('Mónaco'))
    addToHistory('otro', ask('Monza'))
    clearHistory()
    expect(Object.keys(localStorage)).toEqual(['GR-GRAPH-VIEW'])
  })
})
