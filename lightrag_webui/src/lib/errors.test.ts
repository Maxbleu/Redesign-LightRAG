import { describe, expect, test } from 'bun:test'
import { alreadyExists, errText, failedWith, fieldErrors } from './errors'
import { HttpError } from './http'

const answer = (status: number, data: unknown) => new HttpError(status, data)

describe('lo que se enseña de un fallo', () => {
  test('solo las palabras del servidor, sin código ni ruta', () => {
    expect(
      errText(answer(422, { detail: 'No se ha escrito nada. Entidad 1: falta entity_name' }))
    ).toBe('No se ha escrito nada. Entidad 1: falta entity_name')
  })

  test('los valores rechazados dicen de qué campo son', () => {
    const e = answer(422, {
      detail: {
        message: 'Hay valores no válidos',
        errors: { TOP_K: 'tiene que ser un número entero' }
      }
    })
    expect(errText(e)).toBe('Hay valores no válidos: TOP_K tiene que ser un número entero')
    expect(fieldErrors(e)).toEqual({ TOP_K: 'tiene que ser un número entero' })
    expect(fieldErrors(answer(500, null))).toEqual({})
  })

  test('un cuerpo que la API no admite nombra el dato', () => {
    expect(
      errText(
        answer(422, {
          detail: [{ loc: ['body', 'batch_size'], msg: 'Input should be less than 2000' }]
        })
      )
    ).toBe('batch_size: Input should be less than 2000')
  })

  test('las frases de LightRAG se cuentan en español', () => {
    expect(
      errText(
        answer(409, {
          detail:
            'Pipeline is busy with another operation. Wait for the running job to finish before editing the knowledge graph.'
        })
      )
    ).toBe('El pipeline está trabajando. Espera a que termine o cancélalo en Estado.')
    expect(errText(answer(400, { detail: "Source entity 'Senna' does not exist" }))).toBe(
      '«Senna» ya no existe.'
    )
    const taken = answer(400, { detail: "Entity 'Prost' already exists" })
    expect([errText(taken), alreadyExists(taken)]).toEqual([
      'Ya existe una entidad llamada «Prost».',
      true
    ])
    expect(
      alreadyExists(
        answer(409, {
          detail:
            "Document storage already contains 'a.txt' (Status: pending). Delete the existing record before re-uploading."
        })
      )
    ).toBe(true)
    expect(
      errText(answer(400, { detail: "Unsupported file type. Supported types: ('.txt',)" }))
    ).toBe('Formato no admitido.')
  })

  test('sin explicación del servidor se dice qué ha pasado', () => {
    expect(errText(answer(502, '<html>Bad gateway</html>'))).toBe(
      'El servidor ha fallado (502). Vuelve a probar en un momento.'
    )
    expect(errText(answer(404, undefined))).toBe('El servidor no acepta la petición (404).')
  })

  test('un servidor que no contesta no deja un texto en inglés', () => {
    expect(errText({ message: 'Network Error', code: 'ERR_NETWORK' })).toBe(
      'El servidor no responde. Vuelve a probar en un momento.'
    )
    expect(errText(new TypeError('Failed to fetch'))).toBe(
      'El servidor no responde. Vuelve a probar en un momento.'
    )
    expect(errText({ message: 'timeout of 30000ms exceeded', code: 'ECONNABORTED' })).toBe(
      'El servidor tarda demasiado en responder.'
    )
  })

  test('los errores propios se enseñan tal cual', () => {
    expect(errText(new Error('El JSON necesita «entities» o «relationships».'))).toBe(
      'El JSON necesita «entities» o «relationships».'
    )
    expect(failedWith(answer(409, {}), 409)).toBe(true)
  })
})
