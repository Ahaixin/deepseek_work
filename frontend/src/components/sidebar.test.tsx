import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../store/auth'
import { ConversationsProvider } from '../store/convo'
import Sidebar from './Sidebar'

function renderSidebar() {
  const onSelect = vi.fn()
  render(
    <AuthProvider>
      <ConversationsProvider>
        <Sidebar activeId={null} onSelect={onSelect} />
      </ConversationsProvider>
    </AuthProvider>,
  )
  return onSelect
}

describe('Sidebar', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
  })

  it('creates a conversation and notifies selection', async () => {
    const onSelect = renderSidebar()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /新建会话|新建对话/ }))
    await waitFor(() => expect(screen.getByText('新对话')).toBeInTheDocument())
    await waitFor(() => expect(onSelect).toHaveBeenCalledWith(expect.any(Number)))
  })

  it('renames a conversation in place', async () => {
    renderSidebar()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /新建会话|新建对话/ }))
    await waitFor(() => expect(screen.getByText('新对话')).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: /重命名/ }))
    const input = screen.getByDisplayValue('新对话')
    await user.clear(input)
    await user.type(input, '工作笔记')
    await user.keyboard('{Enter}')
    await waitFor(() => expect(screen.getByText('工作笔记')).toBeInTheDocument())
    expect(screen.queryByText('新对话')).not.toBeInTheDocument()
    // persisted to guest storage
    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem('sf_guest_conversations') || '{}')
      expect(stored.conversations[0].title).toBe('工作笔记')
    })
  })

  it('deletes a conversation', async () => {
    renderSidebar()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /新建会话|新建对话/ }))
    await waitFor(() => expect(screen.getByText('新对话')).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: /删除/ }))
    await waitFor(() => expect(screen.queryByText('新对话')).not.toBeInTheDocument())
  })
})
