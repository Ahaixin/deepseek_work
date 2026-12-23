import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from './App'

describe('App shell', () => {
  it('renders app shell with brand', () => {
    render(<App />)
    expect(screen.getAllByText(/deepseek/i).length).toBeGreaterThan(0)
  })

  it('guest (logged-out) sees login/register entry in header', () => {
    localStorage.removeItem('token')
    render(<App />)
    // 未登录用户应有进入登录/注册的入口链接（曾缺失，用户反馈）
    expect(screen.getByRole('link', { name: /登录/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /注册/i })).toBeInTheDocument()
  })
})
