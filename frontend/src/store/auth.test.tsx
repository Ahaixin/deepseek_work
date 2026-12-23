import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider, useAuth } from './auth'
import { GUEST_KEY_STORAGE } from './guest'

function Probe() {
  const auth = useAuth()
  return (
    <div>
      <span data-testid="user">{auth.user ? auth.user.username : 'anon'}</span>
      <button onClick={() => auth.login('alice', 'secret123')}>login</button>
      <button onClick={() => auth.register('bob', 'secret123')}>register</button>
      <button onClick={() => auth.logout()}>logout</button>
    </div>
  )
}

describe('auth store', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('stores guest key in localStorage and keeps it on login', async () => {
    localStorage.setItem(GUEST_KEY_STORAGE, 'sk-guest-123')

    const user = userEvent.setup()
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ access_token: 'jwt-1', user: { id: 1, username: 'alice' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    await user.click(screen.getByText('login'))
    await waitFor(() => expect(localStorage.getItem('token')).toBe('jwt-1'))
    expect(screen.getByTestId('user')).toHaveTextContent('alice')
    // Guest key must remain untouched (Review Focus 1 boundary)
    expect(localStorage.getItem(GUEST_KEY_STORAGE)).toBe('sk-guest-123')
  })

  it('logout clears token but keeps guest key', async () => {
    localStorage.setItem(GUEST_KEY_STORAGE, 'sk-guest-456')
    localStorage.setItem('token', 'jwt-2')

    const user = userEvent.setup()
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )
    await user.click(screen.getByText('logout'))
    expect(localStorage.getItem('token')).toBeNull()
    expect(localStorage.getItem(GUEST_KEY_STORAGE)).toBe('sk-guest-456')
  })
})
