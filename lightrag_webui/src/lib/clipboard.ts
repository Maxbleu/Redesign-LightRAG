import { toast } from './store'

export const copyText = async (text: string, done = 'Copiado') => {
  try {
    await navigator.clipboard.writeText(text)
    toast({ kind: 'ok', title: done })
  } catch {
    toast({
      kind: 'err',
      title: 'No se pudo copiar',
      text: 'El navegador no permite usar el portapapeles aquí.'
    })
  }
}
