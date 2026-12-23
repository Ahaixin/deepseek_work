import { useEffect, useRef, useState } from 'react'
import type { ChatMessage, Conversation } from '../types'
import { consumeSSE, type ChatRequest } from '../api/sse'
import { useConversations } from '../store/convo'
import { loadGuestConversations, saveGuestConversations } from '../store/guest'
import MessageBubble from './MessageBubble'
import ModelSelector from './ModelSelector'
import StopButton from './StopButton'

interface ChatWindowProps {
  conversation: Conversation
  isGuest: boolean
}

/**
 * Streaming chat window: keeps the message list for the active conversation,
 * sends to /api/chat/completions via POST SSE, and persists guest history to localStorage.
 */
export default function ChatWindow({ conversation, isGuest }: ChatWindowProps) {
  const { updateSettings } = useConversations()
  const [messages, setMessages] = useState<ChatMessage[]>(() => conversation.messages ?? [])
  const [streaming, setStreaming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const messagesRef = useRef<ChatMessage[]>(messages)

  const syncRef = (next: ChatMessage[]): void => {
    messagesRef.current = next
    setMessages(next)
  }

  const persistGuest = (next: ChatMessage[]): void => {
    const all = loadGuestConversations()
    const updated = all.map((c) => (c.id === conversation.id ? { ...c, messages: next } : c))
    saveGuestConversations(updated)
  }

  // Reflect a swapped conversation object (settings/messages changes from parent).
  useEffect(() => {
    if (conversation.messages) {
      messagesRef.current = conversation.messages
      setMessages(conversation.messages)
    }
  }, [conversation])

  const send = async (text: string) => {
    const content = text.trim()
    if (!content || streaming) return

    const now = new Date().toISOString()
    const userMsg: ChatMessage = { id: `user-${Date.now()}`, role: 'user', content, created_at: now }
    const assistantId = `assistant-${Date.now()}`
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      reasoning_content: '',
      created_at: now,
    }

    const prev = messagesRef.current
    const nextMessages = [...prev, userMsg, assistantMsg]
    syncRef(nextMessages)
    if (isGuest) persistGuest(nextMessages)

    const body: ChatRequest = {
      // Guest: full history, no conversation_id (backend is stateless for guests).
      conversation_id: isGuest ? undefined : conversation.id,
      messages: [...prev, userMsg],
      model: conversation.model,
      thinking: conversation.thinking,
      search: conversation.search,
    }

    setError(null)
    setStreaming(true)

    try {
      await consumeSSE(body, {
        onMessage: (delta) => {
          const current = messagesRef.current
          const updated = current.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content: m.content + (delta.content ?? ''),
                  reasoning_content: (m.reasoning_content ?? '') + (delta.reasoning_content ?? ''),
                }
              : m,
          )
          syncRef(updated)
          if (isGuest) persistGuest(updated)
        },
        onError: (msg) => setError(msg),
        onDone: () => setStreaming(false),
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setStreaming(false)
    }
  }

  // Local stop: mark the last assistant message as interrupted and keep partial content.
  // Logged-in users additionally hit the backend via StopButton (Review Focus 5).
  const stop = (): void => {
    const current = messagesRef.current
    const updated = current.map((m, i) =>
      i === current.length - 1 && m.role === 'assistant' ? { ...m, interrupted: true } : m,
    )
    syncRef(updated)
    if (isGuest) persistGuest(updated)
    setStreaming(false)
  }

  const handleSend = (): void => {
    const text = draft
    setDraft('')
    void send(text)
  }

  const handleSettings = (patch: { model?: Conversation['model']; thinking?: boolean; search?: boolean }): void => {
    void updateSettings(conversation.id, patch)
  }

  return (
    <div className="chat-window">
      <div className="chat-toolbar">
        <ModelSelector
          model={conversation.model}
          thinking={conversation.thinking}
          search={conversation.search}
          onChange={handleSettings}
        />
        {streaming &&
          (isGuest ? (
            <button type="button" className="stop-button" onClick={stop}>
              停止
            </button>
          ) : (
            <StopButton conversationId={conversation.id} onStopped={stop} />
          ))}
      </div>

      <div className="chat-messages">
        {messages.length === 0 && <div className="chat-empty-hint">输入消息开始对话</div>}
        {messages.map((m) => (
          <MessageBubble key={m.id} message={m} />
        ))}
      </div>

      {error && (
        <div className="chat-error" role="alert">
          {error}
        </div>
      )}

      <div className="chat-input">
        <textarea
          placeholder="发送消息…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              handleSend()
            }
          }}
        />
        <button
          type="button"
          className="send-button"
          onClick={handleSend}
          disabled={streaming || !draft.trim()}
        >
          发送
        </button>
      </div>
    </div>
  )
}
