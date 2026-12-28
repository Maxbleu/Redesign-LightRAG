import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

/** Respuesta del modelo. El HTML que pudiera traer se muestra como texto, nunca se interpreta. */
export default function Markdown({ text }: { text: string }) {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ children, href }) => (
            <a href={href} target="_blank" rel="noreferrer noopener">
              {children}
            </a>
          )
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  )
}
