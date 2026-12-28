import { List, Square } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '@/lib/api'
import { errText } from '@/lib/errors'
import { timeLeft } from '@/lib/pipeline'
import { toast } from '@/lib/store'
import type { Job } from '@/lib/types'
import { Button, Progress } from './ui'

/** Un trabajo en marcha: lo que lleva, lo que le queda, cómo pararlo y dónde verlo. */
export function JobProgress({
  job,
  label,
  unit,
  stop,
  children,
  onStop
}: {
  job: Job
  label: string
  unit: string
  stop: string
  children?: ReactNode
  onStop: () => void
}) {
  const navigate = useNavigate()
  const [asked, setAsked] = useState(false)
  const stopping = asked || job.status === 'cancelling'
  const pct = job.total ? (job.done / job.total) * 100 : 0
  const count = (n: number) => n.toLocaleString('es-ES')
  const cancel = async () => {
    setAsked(true)
    try {
      await api.cancelJob(job.id)
      onStop()
    } catch (e) {
      setAsked(false)
      toast({ kind: 'err', title: 'No se pudo cancelar', text: errText(e) })
    }
  }
  return (
    <>
      <Progress
        label={label}
        value={pct}
        detail={job.total ? `${count(job.done)} de ${count(job.total)} ${unit}` : 'Empezando…'}
        sub={timeLeft(job.created_at, pct)}
      />
      {children}
      <div className="inline">
        <Button kind="dng" icon={<Square size={14} />} disabled={stopping} onClick={cancel}>
          {stopping ? 'Cancelando…' : stop}
        </Button>
        <Button kind="ghost" icon={<List size={16} />} onClick={() => navigate('/estado')}>
          Ver trabajo
        </Button>
      </div>
    </>
  )
}
