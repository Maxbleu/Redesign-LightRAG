/** Un servidor de mentira para las pruebas: contesta a lo que pide `http` y apunta cada petición. */
import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios'
import { http } from '@/lib/http'

type Reply = { status?: number; data?: unknown; headers?: Record<string, string> }
type Route = Reply | ((request: Request) => Reply)
export type Request = { url: string; token: string | null; workspace: string | null }

/** `routes` va por dirección. Lo que no está en la lista se queda sin respuesta, como sin red. */
export function serve(routes: Record<string, Route>) {
  const requests: Request[] = []
  http.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
    const url = config.url!
    const request: Request = {
      url,
      token: (config.headers.get('Authorization') as string)?.replace('Bearer ', '') ?? null,
      workspace: (config.headers.get('LIGHTRAG-WORKSPACE') as string) ?? null
    }
    requests.push(request)
    const route = routes[url]
    if (!route) throw new AxiosError('Network Error', AxiosError.ERR_NETWORK, config)
    const {
      status = 200,
      data = {},
      headers = {}
    } = typeof route === 'function' ? route(request) : route
    const response = { status, statusText: '', data, headers: new AxiosHeaders(headers), config }
    if (status >= 400) throw new AxiosError(`HTTP ${status}`, undefined, config, null, response)
    return response
  }
  return requests
}
