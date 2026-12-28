import { ChevronLeft, ChevronRight } from 'lucide-react'

type Props = {
  page: number
  pages: number
  /** Número de la primera fila que se ve. */
  first: number
  shown: number
  total: number
  onPage: (page: number) => void
}

export function Pager({ page, pages, first, shown, total, onPage }: Props) {
  return (
    <div className="inline between">
      <span className="small muted">
        {shown > 0 && `Mostrando ${first}–${first + shown - 1} de ${total}`}
      </span>
      <div className="inline" style={{ gap: 12 }}>
        <button
          type="button"
          className="hbtn"
          aria-label="Página anterior"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          <ChevronLeft size={16} />
        </button>
        <span style={{ fontWeight: 500, fontSize: 13 }}>
          Página {Math.min(page, pages)} de {pages}
        </span>
        <button
          type="button"
          className="hbtn"
          aria-label="Página siguiente"
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  )
}
