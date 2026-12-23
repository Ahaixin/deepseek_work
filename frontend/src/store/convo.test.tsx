import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from './auth'
import { ConversationsProvider, useConversations } from './convo'

const GUEST_STORAGE = 'sf_guest_conversations'

interface RecordedCall {
  url: string
  method?: string
}

function Probe() {
  const c = useConversations()
  return (
    <div>
      <ul data-testid="conv-titles">
        {c.conversations.map((x) => (
          <li key={x.id}>{x.title}</li>
        ))}
      </ul>
      <button onClick={() => c.createConversation()}>create</button>
      <button onClick={() => c.createConversation({ model: 'pro', thinking: true, search: true })}>create-pro</button>
      <button
        onClick={() => {
          const first = c.conversations[0]
          if (first) c.renameConversation(first.id, 'renamed')
        }}
      >
        rename
      </button>
      <button
        onClick={() => {
          const first = c.conversations[0]
          if (first) c.updateSettings(first.id, { model: 'pro', search: true })
        }}
      >
        settings
      </button>
      <button
        onClick={() => {
          const first = c.conversations[0]
          if (first) c.deleteConversation(first.id)
        }}
      >
        delete
      </button>
    </div>
  )
}

function stubAPI(handler: (url: string, init?: RequestInit) => { status: number; body: unknown }): RecordedCall[] {
  const calls: RecordedCall[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      const method = init?.method
      const rec: RecordedCall = { url, method }
      calls.push(rec)
      const res = handler(url, init)
      const bodyText = res.body === null || res.body === undefined ? null : JSON.stringify(res.body)
      return new Response(bodyText, {
        status: res.status,
        headers: { 'Content-Type': 'application/json' },
      })
    }),
  )
  return calls
}

function renderProbe() {
  return render(
    <AuthProvider>
      <ConversationsProvider>
        <Probe />
      </ConversationsProvider>
    </AuthProvider>,
  )
}

describe('conversation state layer', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
  })

  it('guest conversations stay local and persist to localStorage (no API), and support CRUD', async () => {
    const calls = stubAPI(() => ({ status: 404, body: null }))
    const user = userEvent.setup()
    renderProbe()

    // create
    await user.click(screen.getByText('create'))
    await waitFor(() => expect(screen.getByTestId('conv-titles')).toHaveTextContent('新对话'))
    expect(JSON.parse(localStorage.getItem(GUEST_STORAGE) || '{}').conversations).toHaveLength(1)

    // in-place settings change persists
    await user.click(screen.getByText('settings'))
    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem(GUEST_STORAGE) || '{}').conversations[0]
      expect(saved.model).toBe('pro')
      expect(saved.search).toBe(true)
    })

    // rename persists
    await user.click(screen.getByText('rename'))
    await waitFor(() =>
      expect(JSON.parse(localStorage.getItem(GUEST_STORAGE) || '{}').conversations[0].title).toBe('renamed'),
    )

    // delete removes
    await user.click(screen.getByText('delete'))
    await waitFor(() => expect(screen.getByTestId('conv-titles')).not.toHaveTextContent('renamed'))
    expect(JSON.parse(localStorage.getItem(GUEST_STORAGE) || '{}').conversations).toHaveLength(0)

    // no API was ever hit for conversations
    expect(calls.some((c) => c.url.includes('/api/conversations'))).toBe(false)
  })

  it('after login, list comes from API and guest localStorage history is NOT merged (Review Focus 1)', async () => {
    // A guest conversation pre-exists locally, but a stored token exists (logged in).
    localStorage.setItem(
      GUEST_STORAGE,
      JSON.stringify({
        conversations: [{ id: 1, title: 'guest-conv', model: 'flash', thinking: false, search: false, messages: [] }],
      }),
    )
    localStorage.setItem('token', 'jwt-1')

    const apiList = [
      { id: 101, title: 'api-conv', model: 'pro', thinking: true, search: false },
    ]
    const calls = stubAPI((url) => {
      if (url.includes('/api/auth/me')) return { status: 200, body: { id: 1, username: 'alice' } }
      if (url.includes('/api/conversations')) return { status: 200, body: apiList }
      return { status: 404, body: null }
    })

    renderProbe()

    await waitFor(() => expect(screen.getByTestId('conv-titles')).toHaveTextContent('api-conv'))
    // Guest history must not appear
    expect(screen.getByTestId('conv-titles')).not.toHaveTextContent('guest-conv')
    // Guest localStorage is neither merged nor wiped
    expect(JSON.parse(localStorage.getItem(GUEST_STORAGE) || '{}').conversations[0].title).toBe('guest-conv')
    // The list came from the API
    expect(calls.some((c) => c.url.includes('/api/conversations') && c.method === undefined)).toBe(true)
  })

  it('logged-in create/rename/delete route through the API', async () => {
    localStorage.setItem('token', 'jwt-1')
    const calls = stubAPI((url, init) => {
      if (url.includes('/api/auth/me')) return { status: 200, body: { id: 1, username: 'alice' } }
      if (url.includes('/api/conversations')) {
        if (!init?.method) return { status: 200, body: [] }
        if (init.method === 'POST')
          return { status: 201, body: { id: 500, title: '新对话', model: 'pro', thinking: true, search: true } }
        if (init.method === 'PATCH')
          return { status: 200, body: { id: 500, title: 'renamed', model: 'pro', thinking: true, search: true } }
        if (init.method === 'DELETE') return { status: 204, body: null }
      }
      return { status: 404, body: null }
    })

    const user = userEvent.setup()
    renderProbe()

    await user.click(screen.getByText('create'))
    await waitFor(() => expect(screen.getByTestId('conv-titles')).toHaveTextContent('新对话'))
    expect(calls.some((c) => c.method === 'POST' && c.url.includes('/api/conversations'))).toBe(true)

    await user.click(screen.getByText('rename'))
    await waitFor(() => expect(screen.getByTestId('conv-titles')).toHaveTextContent('renamed'))
    expect(calls.some((c) => c.method === 'PATCH' && c.url.includes('/api/conversations'))).toBe(true)

    await user.click(screen.getByText('delete'))
    await waitFor(() => expect(screen.getByTestId('conv-titles')).not.toHaveTextContent('renamed'))
    expect(calls.some((c) => c.method === 'DELETE' && c.url.includes('/api/conversations'))).toBe(true)
  })
})
