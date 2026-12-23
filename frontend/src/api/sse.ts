import { getToken } from './http'
import type { ChatMessage, ModelKey } from '../types'
import { modelToId } from '../types'
import { GUEST_KEY_STORAGE } from '../store/guest'

export interface SSEDelta {
  content?: string
  reasoning_content?: string
}

export interface SSEHandlers {
  onMessage: (delta: SSEDelta) => void
  onError?: (message: string) => void
  onDone?: () => void
}

/** Full request body for POST /api/chat/completions (spec 5.4). */
export interface ChatRequest {
  conversation_id?: number
  messages: ChatMessage[]
  model: ModelKey
  thinking: boolean
  search: boolean
}

interface ChatRequestBody {
  conversation_id?: number
  messages: Array<{ role: string; content: string }>
  model: string
  thinking: boolean
  search: boolean
  /** 访客模式必需：后端代理 LLM 用（spec 4.2：访客 key 随请求上送） */
  api_key?: string
}

const DONE = '[DONE]'

/**
 * Consume a POST SSE stream via fetch ReadableStream (EventSource cannot POST).
 * Frames are separated by blank lines; each frame may carry `event:` and `data:` lines.
 */
export async function consumeSSE(body: ChatRequest, handlers: SSEHandlers): Promise<void> {
  const headers = new Headers({ 'Content-Type': 'application/json', Accept: 'text/event-stream' })
  const token = getToken()

  const requestBody: ChatRequestBody = {
    conversation_id: body.conversation_id,
    messages: body.messages.map((m) => ({ role: m.role, content: m.content })),
    model: modelToId(body.model),
    thinking: body.thinking,
    search: body.search,
    // 访客模式：后端必需 api_key（代理 LLM 用），从本地 storage 读取带上
    api_key: token ? undefined : (localStorage.getItem(GUEST_KEY_STORAGE) ?? undefined),
  }

  if (token) headers.set('Authorization', `Bearer ${token}`)

  const res = await fetch('/api/chat/completions', {
    method: 'POST',
    headers,
    body: JSON.stringify(requestBody),
  })

  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => res.statusText)
    handlers.onError?.(detail || `HTTP ${res.status}`)
    return
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  const dispatch = (frameText: string) => {
    const eventLine = frameText.split('\n').find((line) => line.startsWith('event:'))
    const dataLines = frameText
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart())
    const event = eventLine ? eventLine.slice(6).trim() : 'message'
    const data = dataLines.join('\n')

    if (data === DONE) {
      handlers.onDone?.()
      return
    }
    if (event === 'error') {
      let msg = data
      try {
        msg = JSON.parse(data).error ?? JSON.parse(data).message ?? data
      } catch {
        // keep raw
      }
      handlers.onError?.(msg)
      return
    }
    // default / message event
    let delta: SSEDelta = { content: data }
    try {
      const parsed = JSON.parse(data) as SSEDelta
      if (typeof parsed === 'object' && parsed !== null) delta = parsed
    } catch {
      // plain text: treat as content
    }
    handlers.onMessage(delta)
  }

  const processBuffer = () => {
    let sep = buffer.indexOf('\n\n')
    while (sep !== -1) {
      const frame = buffer.slice(0, sep).trim()
      if (frame) dispatch(frame)
      buffer = buffer.slice(sep + 2)
      sep = buffer.indexOf('\n\n')
    }
  }

  // eslint-disable-next-line no-constant-condition
  while (true) {
    const { done, value } = await reader.read()
    buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done })
    processBuffer()
    if (done) break
  }

  // flush trailing un-terminated data (some servers omit the final blank line)
  const tail = buffer.trim()
  if (tail) dispatch(tail)
}
