import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { ReactElement } from 'react'
import { AuthProvider } from '../store/auth'
import Login from './Login'
import Register from './Register'

const LOGIN_OK = { access_token: 't1', user: { id: 1, username: 'alice' } }

function renderAt(path: string, element: ReactElement) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <Routes>
          <Route path={path} element={element} />
          <Route path="/" element={<div data-testid="chat-home">Chat 首页</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
}

describe('auth pages', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
  })

  it('login submits and navigates home', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(LOGIN_OK), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    )
    renderAt('/login', <Login />)
    const user = userEvent.setup()
    await user.type(screen.getByPlaceholderText(/用户名/), 'alice')
    await user.type(screen.getByPlaceholderText(/密码/), 'secret123')
    await user.click(screen.getByRole('button', { name: /登录/ }))
    expect(await screen.findByTestId('chat-home')).toBeInTheDocument()
    expect(localStorage.getItem('token')).toBe('t1')
  })

  it('login shows error on failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ detail: '用户名或密码错误' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    )
    renderAt('/login', <Login />)
    const user = userEvent.setup()
    await user.type(screen.getByPlaceholderText(/用户名/), 'alice')
    await user.type(screen.getByPlaceholderText(/密码/), 'wrong')
    await user.click(screen.getByRole('button', { name: /登录/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/用户名或密码错误/)
    expect(localStorage.getItem('token')).toBeNull()
  })

  it('register submits and navigates home', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(LOGIN_OK), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    )
    renderAt('/register', <Register />)
    const user = userEvent.setup()
    await user.type(screen.getByPlaceholderText(/用户名/), 'bob')
    await user.type(screen.getByPlaceholderText(/密码/), 'secret123')
    await user.click(screen.getByRole('button', { name: /注册/ }))
    expect(await screen.findByTestId('chat-home')).toBeInTheDocument()
    expect(localStorage.getItem('token')).toBe('t1')
  })
})
