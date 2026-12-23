import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../store/auth'
import KeyManager from './KeyManager'

interface Call {
  url: string
  method?: string
  body?: string
}

function stubAPI(handler: (url: string, init?: RequestInit) => { status: number; body: unknown }): Call[] {
  const calls: Call[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      const call: Call = { url, method: init?.method, body: init?.body as string | undefined }
      calls.push(call)
      const res = handler(url, init)
      const text =
        res.body === null || res.body === undefined
          ? null
          : JSON.stringify(res.body)
      return new Response(text, {
        status: res.status,
        headers: { 'Content-Type': 'application/json' },
      })
    }),
  )
  return calls
}

function renderLoggedIn() {
  return render(
    <AuthProvider>
      <KeyManager />
    </AuthProvider>,
  )
}

describe('KeyManager', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
  })

  it('binds a new key, sets default, and unbinds (logged-in)', async () => {
    localStorage.setItem('token', 'jwt-1')
    let bound = false
    let default2 = false
    const calls = stubAPI((url, init) => {
      if (url.includes('/api/auth/me')) return { status: 200, body: { id: 1, username: 'alice' } }
      if (url.includes('/api/keys')) {
        const method = init?.method
        if (!method) {
          if (bound)
            return {
              status: 200,
              body: [
                { id: 1, label: '默认key', is_default: !default2 },
                { id: 2, label: '备用key', is_default: default2 },
              ],
            }
          return { status: 200, body: [{ id: 1, label: '默认key', is_default: true }] }
        }
        if (method === 'POST') {
          bound = true
          return { status: 201, body: { id: 2, label: '备用key', is_default: false } }
        }
        if (method === 'PATCH') {
          default2 = true
          return { status: 200, body: { id: 2, label: '备用key', is_default: true } }
        }
        if (method === 'DELETE') return { status: 204, body: null }
      }
      return { status: 404, body: null }
    })

    renderLoggedIn()
    const user = userEvent.setup()

    // initial list load
    await waitFor(() => expect(screen.getByText('默认key')).toBeInTheDocument())

    // bind a new key
    await user.type(screen.getByLabelText(/新 API key|API key 输入/), 'sk-test-new')
    await user.type(screen.getByPlaceholderText(/标签/), '备用key')
    await user.click(screen.getByRole('button', { name: /绑定/ }))
    await waitFor(() => expect(screen.getByText('备用key')).toBeInTheDocument())
    const post = calls.find((c) => c.method === 'POST' && c.url.includes('/api/keys'))
    expect(post).toBeTruthy()
    expect(post?.body).toContain('sk-test-new')

    // set default on the second key
    await user.click(screen.getAllByRole('button', { name: /设为默认/ })[0])
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true))

    // unbind the first key
    await user.click(screen.getAllByRole('button', { name: /解绑/ })[0])
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE' && c.url.includes('/api/keys'))).toBe(true))
  })

  it('guest mode shows a single API key input persisted to localStorage', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({}), { status: 200, headers: { 'Content-Type': 'application/json' } }),
      ),
    )
    renderLoggedIn()
    const user = userEvent.setup()
    const input = screen.getByLabelText(/访客|API key/)
    await user.type(input, 'sk-guest-abc')
    await waitFor(() => expect(localStorage.getItem('sf_api_key')).toBe('sk-guest-abc'))
  })
})
