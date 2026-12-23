import { request } from './http'
import type { Conversation, ConversationSettings, ModelKey } from '../types'
import { modelFromId, modelToId } from '../types'

/** Raw shape returned by the backend (model is a full model id string). */
interface BackendConversation {
  id: number
  title: string
  model: string
  thinking: boolean
  search: boolean
  created_at?: string
  updated_at?: string
}

function mapFrom(backend: BackendConversation): Conversation {
  return {
    id: backend.id,
    title: backend.title,
    model: modelFromId(backend.model),
    thinking: backend.thinking,
    search: backend.search,
    created_at: backend.created_at,
    updated_at: backend.updated_at,
  }
}

function createPayload(settings?: ConversationSettings) {
  return {
    title: settings?.title ?? '新对话',
    model: modelToId(settings?.model ?? 'flash'),
    thinking: settings?.thinking ?? false,
    search: settings?.search ?? false,
  }
}

export async function listConversations(): Promise<Conversation[]> {
  const data = await request<BackendConversation[]>('/conversations')
  return data.map(mapFrom)
}

export async function createConversation(settings?: ConversationSettings): Promise<Conversation> {
  const backend = await request<BackendConversation>('/conversations', {
    method: 'POST',
    body: JSON.stringify(createPayload(settings)),
  })
  return mapFrom(backend)
}

export async function deleteConversation(id: number): Promise<void> {
  await request<void>(`/conversations/${id}`, { method: 'DELETE' })
}

export async function renameConversation(id: number, title: string): Promise<Conversation> {
  const backend = await request<BackendConversation>(`/conversations/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ title }),
  })
  return mapFrom(backend)
}

export async function updateConversationSettings(
  id: number,
  patch: ConversationSettings,
): Promise<Conversation> {
  const body: Record<string, unknown> = {}
  if (patch.model !== undefined) body.model = modelToId(patch.model)
  if (patch.thinking !== undefined) body.thinking = patch.thinking
  if (patch.search !== undefined) body.search = patch.search
  const backend = await request<BackendConversation>(`/conversations/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  })
  return mapFrom(backend)
}

export async function stopConversation(id: number): Promise<void> {
  await request<void>(`/conversations/${id}/stop`, { method: 'POST' })
}

export type { ModelKey }
