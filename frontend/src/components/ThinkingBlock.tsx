import { useState } from 'react'

/** Collapsible block for the model's reasoning content (separate from the answer). */
export default function ThinkingBlock({ reasoning }: { reasoning: string }) {
  const [open, setOpen] = useState(true)

  if (!reasoning) return null

  return (
    <div className="thinking-block">
      <button
        type="button"
        className="thinking-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        深度思考{open ? ' ▾' : ' ▸'}
      </button>
      {open && <div className="thinking-content">{reasoning}</div>}
    </div>
  )
}
