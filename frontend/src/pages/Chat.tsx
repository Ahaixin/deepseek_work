import { useEffect, useState } from 'react'
import { useAuth } from '../store/auth'
import { useConversations } from '../store/convo'
import ChatWindow from '../components/ChatWindow'
import Sidebar from '../components/Sidebar'
import KeyManager from '../components/KeyManager'

export default function Chat() {
  const { token } = useAuth()
  const { conversations, createConversation } = useConversations()
  const [activeId, setActiveId] = useState<number | null>(null)
  const isGuest = !token

  // Auto-select the first conversation when the list loads.
  useEffect(() => {
    if (activeId === null && conversations.length > 0) {
      setActiveId(conversations[0].id)
    }
  }, [conversations, activeId])

  const active = conversations.find((c) => c.id === activeId) ?? null

  const handleNew = async () => {
    const created = await createConversation()
    setActiveId(created.id)
  }

  return (
    <main className="chat-layout">
      <aside className="sidebar-column">
        <Sidebar activeId={activeId} onSelect={setActiveId} />
        <KeyManager />
      </aside>
      <section className="chat-main">
        {active ? (
          <ChatWindow key={active.id} conversation={active} isGuest={isGuest} />
        ) : (
          <div className="chat-empty">
            <p>还没有会话</p>
            <button type="button" onClick={() => void handleNew()}>
              新建对话
            </button>
          </div>
        )}
      </section>
    </main>
  )
}
