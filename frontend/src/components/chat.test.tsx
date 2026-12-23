import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Conversation } from '../types'
import { AuthProvider } from '../store/auth'
import { ConversationsProvider } from '../store/convo'
import ChatWindow from './ChatWindow'
import ModelSelector from './ModelSelector'
import StopButton from './StopButton'

function streamResponse(text: string): Response {
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(text))
      controller.close()
    },
  })
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } })
}

describe('ModelSelector', () => {
  it('disables thinking switch when the model lacks support (Review Focus 3)', () => {
    const onChange = vi.fn()
    render(<ModelSelector model="flash" thinking={true} search={false} onChange={onChange} />)
    expect(screen.getByLabelText(/深度思考/)).toBeDisabled()
    expect(screen.getByText(/Flash 模型不支持深度思考/)).toBeInTheDocument()
    // search remains available
    expect(screen.getByLabelText(/联网搜索/)).toBeEnabled()
  })

  it('enables thinking switch for Pro and toggles it', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<ModelSelector model="pro" thinking={false} search={false} onChange={onChange} />)
    const thinking = screen.getByLabelText(/深度思考/)
    expect(thinking).toBeEnabled()
    await user.click(thinking)
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ thinking: true }))
  })
})

describe('StopButton', () => {
  it('posts to the stop endpoint (Review Focus 5)', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({}), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const onStopped = vi.fn()
    const user = userEvent.setup()
    render(<StopButton conversationId={42} onStopped={onStopped} />)
    await user.click(screen.getByRole('button', { name: /停止生成/ }))
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/conversations/42/stop'),
      expect.objectContaining({ method: 'POST' }),
    )
    await waitFor(() => expect(onStopped).toHaveBeenCalled())
  })
})

describe('ChatWindow', () => {
  it('streams assistant thinking and content deltas into the DOM', async () => {
    const body = [
      'event: message',
      'data: {"reasoning_content":"思考中","content":"Hello"}',
      '',
      'event: message',
      'data: {"content":" world"}',
      '',
      'data: [DONE]',
      '',
    ].join('\n')
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (url: string) => {
        if (url.includes('/api/chat/completions')) return streamResponse(body)
        return new Response(JSON.stringify({}), { status: 200 })
      }),
    )
    const conversation: Conversation = {
      id: 7,
      title: '会话',
      model: 'flash',
      thinking: false,
      search: false,
    }
    const user = userEvent.setup()
    render(
      <AuthProvider>
        <ConversationsProvider>
          <ChatWindow conversation={conversation} isGuest />
        </ConversationsProvider>
      </AuthProvider>,
    )
    await user.type(screen.getByPlaceholderText(/发送消息/), 'hi')
    await user.click(screen.getByRole('button', { name: /发送/ }))
    await waitFor(() => expect(screen.getByText(/Hello world/)).toBeInTheDocument())
    expect(screen.getByText(/思考中/)).toBeInTheDocument()
  })
})
