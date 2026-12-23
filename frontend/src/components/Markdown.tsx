import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

/** Streaming-friendly Markdown renderer (react-markdown + GFM tables). */
export default function Markdown({ content }: { content: string }) {
  return (
    <div className="markdown-body">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
    </div>
  )
}
