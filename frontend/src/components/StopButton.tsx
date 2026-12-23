import { useState } from 'react'
import { stopConversation } from '../api/convo'

interface StopButtonProps {
  conversationId: number
  onStopped?: () => void
}

/** Triggers POST /api/conversations/{id}/stop (Review Focus 5). */
export default function StopButton({ conversationId, onStopped }: StopButtonProps) {
  const [pending, setPending] = useState(false)

  const handleStop = async () => {
    setPending(true)
    try {
      await stopConversation(conversationId)
      onStopped?.()
    } finally {
      setPending(false)
    }
  }

  return (
    <button type="button" className="stop-button" onClick={handleStop} disabled={pending}>
      停止生成
    </button>
  )
}
