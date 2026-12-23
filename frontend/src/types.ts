export type Role = 'user' | 'assistant'

export type ModelKey = 'flash' | 'pro'

export interface ChatMessage {
  id: string
  role: Role
  content: string
  reasoning_content?: string
  interrupted?: boolean
  created_at?: string
}

export interface Conversation {
  id: number
  title: string
  model: ModelKey
  thinking: boolean
  search: boolean
  created_at?: string
  updated_at?: string
  /** Present when loaded (guest from localStorage, or backend includes messages). */
  messages?: ChatMessage[]
}

export interface ConversationSettings {
  model?: ModelKey
  thinking?: boolean
  search?: boolean
  title?: string
}

export interface User {
  id: number
  username: string
}

export interface AuthResponse {
  access_token: string
  user: User
}

/** Backend key row. */
export interface StoredKey {
  id: number
  label: string
  is_default: boolean
  created_at?: string
}

/** Model capability matrix; per spec 5.8, Flash does not support thinking. */
export interface ModelCapabilities {
  supports_thinking: boolean
}

export const MODELS: Record<ModelKey, { id: string; label: string; capabilities: ModelCapabilities }> = {
  flash: {
    id: 'deepseek-ai/DeepSeek-V4-Flash',
    label: 'Flash',
    capabilities: { supports_thinking: false },
  },
  pro: {
    id: 'deepseek-ai/DeepSeek-V4-Pro',
    label: 'Pro',
    capabilities: { supports_thinking: true },
  },
}

export const DEFAULT_SETTINGS: ConversationSettings = {
  model: 'flash',
  thinking: false,
  search: false,
}

/** Backend stores the full model id string; the frontend uses a short key. */
export function modelToId(model: ModelKey): string {
  return MODELS[model].id
}

export function modelFromId(id: string): ModelKey {
  return id === MODELS.pro.id ? 'pro' : 'flash'
}
