import { describe, expect, it, vi } from 'vitest'
import { consumeSSE } from './sse'

function streamResponse(text: string): Response {
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(text))
      controller.close()
    },
  })
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } })
}

describe('consumeSSE', () => {
  it('parses event/data frames until [DONE]', async () => {
    const body = [
      'event: message',
      'data: {"reasoning_content":"先思考","content":"Hello"}',
      '',
      'event: message',
      'data: {"content":" world"}',
      '',
      'data: [DONE]',
      '',
    ].join('\n')

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(streamResponse(body)))

    const deltas: Array<{ content?: string; reasoning_content?: string }> = []
    let doneCount = 0

    await consumeSSE(
      { messages: [], model: 'flash', thinking: false, search: false },
      {
        onMessage: (d) => deltas.push(d),
        onError: () => undefined,
        onDone: () => {
          doneCount += 1
        },
      },
    )

    expect(deltas).toEqual([
      { reasoning_content: '先思考', content: 'Hello' },
      { content: ' world' },
    ])
    expect(doneCount).toBe(1)
  })

  it('passes error events through via onError', async () => {
    const body = ['event: error', 'data: {"error":"rate limit 429","message":"上游限流"}', ''].join('\n')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(streamResponse(body)))

    const errors: string[] = []
    await consumeSSE(
      { messages: [], model: 'flash', thinking: false, search: false },
      {
        onMessage: () => undefined,
        onError: (m) => errors.push(m),
      },
    )
    expect(errors.length).toBe(1)
    expect(errors[0]).toContain('rate limit 429')
  })

  it('treats plain-text message data as content', async () => {
    const body = ['event: message', 'data: plain text reply', '', 'data: [DONE]', ''].join('\n')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(streamResponse(body)))

    const deltas: string[] = []
    await consumeSSE(
      { messages: [], model: 'flash', thinking: false, search: false },
      {
        onMessage: (d) => deltas.push(d.content ?? ''),
        onDone: () => undefined,
      },
    )
    expect(deltas).toEqual(['plain text reply'])
  })

  it('guest mode sends api_key from localStorage (访客契约对齐)', async () => {
    localStorage.setItem('sf_api_key', 'sk-guest-abc')
    localStorage.removeItem('token')

    let capturedBody: unknown
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
        capturedBody = JSON.parse(String(init?.body))
        return streamResponse('data: [DONE]\n\n')
      }),
    )

    await consumeSSE(
      { messages: [], model: 'flash', thinking: false, search: false },
      { onMessage: () => undefined, onDone: () => undefined },
    )

    expect(capturedBody).toMatchObject({ api_key: 'sk-guest-abc' })
  })

  it('logged-in mode does not send api_key (后端走默认 key)', async () => {
    localStorage.setItem('token', 'jwt-token-123')
    localStorage.setItem('sf_api_key', 'sk-should-ignore')

    let capturedBody: unknown
    let capturedAuth: string | null = null
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
        capturedBody = JSON.parse(String(init?.body))
        const h = init?.headers as Headers | undefined
        capturedAuth = h?.get?.('Authorization') ?? null
        return streamResponse('data: [DONE]\n\n')
      }),
    )

    await consumeSSE(
      { messages: [], model: 'pro', thinking: true, search: false },
      { onMessage: () => undefined, onDone: () => undefined },
    )

    expect(capturedAuth).toBe('Bearer jwt-token-123')
    expect(capturedBody).not.toHaveProperty('api_key')
  })
})
