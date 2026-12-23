import type { ChatMessage, Conversation } from '../types'

export const GUEST_KEY_STORAGE = 'sf_api_key'
const GUEST_CONVERSATIONS_STORAGE = 'sf_guest_conversations'

/** Guest API key lives in its own localStorage slot, independent of auth. */
export function getGuestKey(): string {
  return localStorage.getItem(GUEST_KEY_STORAGE) ?? ''
}

export function setGuestKey(key: string): void {
  localStorage.setItem(GUEST_KEY_STORAGE, key)
}

interface GuestConversationsShape {
  conversations: Conversation[]
}

/** Read guest conversations from localStorage (Task 14 uses this model). */
export function loadGuestConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(GUEST_CONVERSATIONS_STORAGE)
    if (!raw) return []
    const parsed = JSON.parse(raw) as GuestConversationsShape | Conversation[]
    if (Array.isArray(parsed)) return parsed
    return parsed.conversations ?? []
  } catch {
    return []
  }
}

export function saveGuestConversations(conversations: Conversation[]): void {
  localStorage.setItem(GUEST_CONVERSATIONS_STORAGE, JSON.stringify({ conversations }))
}

/** A helper for tests / KeyManager: confirm the key is stored and returned. */
let messageCounter = 0

export function nextGuestId(): string {
  return `guest-${Date.now().toString(36)}-${(messageCounter++).toString(36)}`
}

export type GuestConversationDraft = Omit<Conversation, 'id'>

export function createGuestConversation(draft: GuestConversationDraft): Conversation {
  const now = new Date().toISOString()
  return {
    id: Date.now(),
    title: draft.title ?? '新对话',
    model: draft.model ?? 'flash',
    thinking: draft.thinking ?? false,
    search: draft.search ?? false,
    created_at: draft.created_at ?? now,
    updated_at: draft.updated_at ?? now,
    messages: draft.messages ?? [],
  }
}

export function addGuestMessage(conversation: Conversation, message: ChatMessage): Conversation {
  return {
    ...conversation,
    messages: [...(conversation.messages ?? []), message],
    updated_at: new Date().toISOString(),
  }
}

export function updateGuestMessage(
  conversation: Conversation,
  messageId: string,
  patch: Partial<ChatMessage>,
): Conversation {
  return {
    ...conversation,
    messages: (conversation.messages ?? []).map((m) =>
      m.id === messageId ? { ...m, ...patch } : m,
    ),
    updated_at: new Date().toISOString(),
  }
}
