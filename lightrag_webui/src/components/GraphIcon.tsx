import { type LucideProps } from 'lucide-react'
import { forwardRef } from 'react'

/** Icono del grafo, el mismo en el logotipo, el menú y los botones: tres entidades unidas. */
export const GraphIcon = forwardRef<SVGSVGElement, Omit<LucideProps, 'absoluteStrokeWidth'>>(
  function GraphIcon({ size = 24, strokeWidth = 1.75, ...rest }, ref) {
    return (
      <svg
        ref={ref}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        {...rest}
      >
        <circle cx="6" cy="6" r="2.5" />
        <circle cx="18" cy="8" r="2.5" />
        <circle cx="12" cy="18" r="2.5" />
        <path d="M8.3 6.4l7.4 1.2M7.3 8.2l3.6 7.6M16.9 10.2l-3.7 5.6" />
      </svg>
    )
  }
)
