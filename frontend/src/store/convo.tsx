import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import type { Conversation, ConversationSettings } from '../types'
import { useAuth } from './auth'
import { createGuestConversation, loadGuestConversations, saveGuestConversations } from './guest'
import * as api from '../api/convo'

interface ConversationsContextValue {
  conversations: Conversation[]
  loading: boolean
  createConversation: (settings?: ConversationSettings) => Promise<Conversation>
  renameConversation: (id: number, title: string) => Promise<void>
  deleteConversation: (id: number) => Promise<void>
  updateSettings: (id: number, patch: ConversationSettings) => Promise<void>
}

const ConversationsContext = createContext<ConversationsContextValue | null>(null)

function persistGuest(next: Conversation[]) {
  saveGuestConversations(next)
}

function patchConversation(list: Conversation[], id: number, updater: (c: Conversation) => Conversation): Conversation[] {
  return list.map((c) => (c.id === id ? updater(c) : c))
}

export function ConversationsProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth()
  const isGuest = !token
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [loading, setLoading] = useState(!isGuest)

  // Load the right source whenever the auth boundary flips.
  // Guest history is never merged with account data (Review Focus 1).
  useEffect(() => {
    let cancelled = false
    if (isGuest) {
      setConversations(loadGuestConversations())
      setLoading(false)
    } else {
      setLoading(true)
      api
        .listConversations()
        .then((list) => {
          if (!cancelled) setConversations(list)
        })
        .catch(() => {
          if (!cancelled) setConversations([])
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }
    return () => {
      cancelled = true
    }
  }, [isGuest])

  const createConversation = async (settings?: ConversationSettings): Promise<Conversation> => {
    if (isGuest) {
      const convo = createGuestConversation({
        title: settings?.title ?? '新对话',
        model: settings?.model ?? 'flash',
        thinking: settings?.thinking ?? false,
        search: settings?.search ?? false,
      })
      setConversations((prev) => {
        const next = [...prev, convo]
        persistGuest(next)
        return next
      })
      return convo
    }
    const convo = await api.createConversation(settings)
    setConversations((prev) => [...prev, convo])
    return convo
  }

  const renameConversation = async (id: number, title: string) => {
    if (isGuest) {
      setConversations((prev) => {
        const next = patchConversation(prev, id, (c) => ({ ...c, title }))
        persistGuest(next)
        return next
      })
      return
    }
    const updated = await api.renameConversation(id, title)
    setConversations((prev) => patchConversation(prev, id, () => updated))
  }

  const deleteConversation = async (id: number) => {
    if (isGuest) {
      setConversations((prev) => {
        const next = prev.filter((c) => c.id !== id)
        persistGuest(next)
        return next
      })
      return
    }
    await api.deleteConversation(id)
    setConversations((prev) => prev.filter((c) => c.id !== id))
  }

  const updateSettings = async (id: number, patch: ConversationSettings) => {
    if (isGuest) {
      setConversations((prev) => {
        const next = patchConversation(prev, id, (c) => ({ ...c, ...patch }))
        persistGuest(next)
        return next
      })
      return
    }
    const updated = await api.updateConversationSettings(id, patch)
    setConversations((prev) => patchConversation(prev, id, () => updated))
  }

  const value: ConversationsContextValue = {
    conversations,
    loading,
    createConversation,
    renameConversation,
    deleteConversation,
    updateSettings,
  }

  return <ConversationsContext.Provider value={value}>{children}</ConversationsContext.Provider>
}

export function useConversations(): ConversationsContextValue {
  const ctx = useContext(ConversationsContext)
  if (!ctx) throw new Error('useConversations must be used within ConversationsProvider')
  return ctx
}
