import { Link } from 'react-router-dom'
import { GraphIcon } from './GraphIcon'

export function Logo() {
  return (
    <Link to="/" className="gr-logo" aria-label="GraphRAG, ir al grafo">
      <span className="mark">
        <GraphIcon size={18} strokeWidth={2} />
      </span>
      GraphRAG
    </Link>
  )
}
