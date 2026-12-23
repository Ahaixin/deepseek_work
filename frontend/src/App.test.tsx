import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from './App'

describe('App shell', () => {
  it('renders app shell with brand', () => {
    render(<App />)
    expect(screen.getAllByText(/deepseek/i).length).toBeGreaterThan(0)
  })
})
