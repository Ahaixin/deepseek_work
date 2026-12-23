import { useState } from 'react'
import { useConversations } from '../store/convo'

interface SidebarProps {
  activeId: number | null
  onSelect: (id: number) => void
}

/** Conversation list sidebar with create / rename (in place) / delete. */
export default function Sidebar({ activeId, onSelect }: SidebarProps) {
  const { conversations, createConversation, renameConversation, deleteConversation } = useConversations()
  const [editingId, setEditingId] = useState<number | null>(null)
  const [titleDraft, setTitleDraft] = useState('')

  const handleNew = async () => {
    const created = await createConversation()
    onSelect(created.id)
  }

  const startEdit = (id: number) => {
    const target = conversations.find((c) => c.id === id)
    if (!target) return
    setTitleDraft(target.title)
    setEditingId(id)
  }

  const commitEdit = async () => {
    if (editingId === null) return
    const title = titleDraft.trim() || '新对话'
    await renameConversation(editingId, title)
    setEditingId(null)
    setTitleDraft('')
  }

  const cancelEdit = () => {
    setEditingId(null)
    setTitleDraft('')
  }

  return (
    <aside className="sidebar" data-testid="sidebar">
      <div className="sidebar-header">
        <button type="button" onClick={() => void handleNew()}>
          新建对话
        </button>
      </div>
      <ul className="sidebar-list">
        {conversations.map((c) => (
          <li key={c.id} className={`sidebar-item ${c.id === activeId ? 'active' : ''}`}>
            {editingId === c.id ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void commitEdit()
                }}
              >
                <input
                  type="text"
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onBlur={() => void commitEdit()}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') cancelEdit()
                  }}
                  aria-label="会话标题"
                />
              </form>
            ) : (
              <button type="button" className="sidebar-title" onClick={() => onSelect(c.id)}>
                {c.title}
              </button>
            )}
            {editingId !== c.id && (
              <span className="sidebar-actions">
                <button type="button" aria-label="重命名" onClick={() => startEdit(c.id)}>
                  重命名
                </button>
                <button type="button" aria-label="删除" onClick={() => void deleteConversation(c.id)}>
                  删除
                </button>
              </span>
            )}
          </li>
        ))}
        {conversations.length === 0 && <li className="sidebar-empty">暂无会话</li>}
      </ul>
    </aside>
  )
}
