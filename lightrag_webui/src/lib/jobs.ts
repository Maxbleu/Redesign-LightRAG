/** Trabajos en segundo plano: importar un grafo y re-embeber un workspace. */
import type { Job } from './types'

export const JOB_STATUS: Record<string, string> = {
  running: 'En marcha',
  queued: 'En cola',
  cancelling: 'Cancelando',
  done: 'Terminado',
  failed: 'Falló',
  cancelled: 'Cancelado'
}

export const isLive = (job?: Job | null) =>
  !!job && ['running', 'queued', 'cancelling'].includes(job.status)
