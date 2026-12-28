/** Estado de la ingesta del workspace: avance real, cancelar y, donde se pida, el registro. */
import { Check, Square } from 'lucide-react'
import { type ReactNode } from 'react'
import { Button, Callout, Card, Progress } from '@/components/ui'
import { lightrag } from '@/lib/api'
import { errText } from '@/lib/errors'
import { ingest, refreshPipeline, stepText, timeLeft } from '@/lib/pipeline'
import { toast, useApp } from '@/lib/store'

const cancel = async () => {
  try {
    await lightrag.cancelPipeline()
    toast({
      kind: 'info',
      title: 'Cancelando el pipeline',
      text: 'Termina las llamadas que ya están en curso y se detiene.'
    })
  } catch (e) {
    toast({ kind: 'err', title: 'No se pudo cancelar', text: errText(e) })
  }
  refreshPipeline()
}

export function PipelineCard({
  title = 'Pipeline de ingesta',
  actions,
  idle,
  children
}: {
  title?: ReactNode
  actions?: ReactNode
  idle?: ReactNode
  children?: ReactNode
}) {
  const pipe = useApp((s) => s.pipeline)
  const now = ingest(pipe)
  return (
    <Card title={title} p16>
      {pipe?.recovery_required && (
        <Callout kind="err" title="La ingesta está detenida">
          Un trabajo anterior quedó a medias y los nuevos se rechazan. Reinicia el servicio; si
          sigue igual, <code className="mono">POST /documents/recovery/force_reset</code> quita el
          bloqueo sin reparar los datos.
        </Callout>
      )}
      {now ? (
        <Progress
          label={now.title}
          value={now.pct}
          detail={now.step}
          sub={timeLeft(pipe?.job_start, now.pct)}
        />
      ) : (
        <div className="stack g8">
          <div className="inline" style={{ gap: 10, fontWeight: 500 }}>
            <Check size={18} />
            En reposo
          </div>
          <p className="small muted" style={{ margin: 0 }}>
            {idle || stepText(pipe?.latest_message) || 'No hay documentos en proceso.'}
          </p>
        </div>
      )}
      <div className="inline">
        {now && (
          <Button
            kind="dng"
            icon={<Square size={14} />}
            disabled={pipe?.cancellation_requested}
            onClick={cancel}
          >
            {pipe?.cancellation_requested ? 'Cancelando…' : 'Cancelar pipeline'}
          </Button>
        )}
        {actions}
      </div>
      {children}
    </Card>
  )
}
