/** Un token como los del servidor, para las pruebas. La firma da igual: la interfaz no la comprueba. */
import type { Claims } from '@/lib/token'

const encode = (value: object) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

export const secondsFromNow = (seconds: number) => Math.floor(Date.now() / 1000) + seconds

export const tokenFor = (claims: Claims) =>
  [encode({ alg: 'HS256' }), encode({ exp: secondsFromNow(3600), ...claims }), 'firma'].join('.')
