import { request } from './http'
import type { StoredKey } from '../types'

export interface KeyPatch {
  is_default?: boolean
  label?: string
}

/** Get the account's bound keys. */
export async function listKeys(): Promise<StoredKey[]> {
  return request<StoredKey[]>('/keys')
}

/** Bind a new SiliconFlow key; the first bound key becomes default (backend). */
export async function bindKey(key: string, label?: string): Promise<StoredKey> {
  return request<StoredKey>('/keys', {
    method: 'POST',
    body: JSON.stringify({ key, label }),
  })
}

/** Unbind a key. If it was default, the backend promotes the next one. */
export async function unbindKey(id: number): Promise<void> {
  await request<void>(`/keys/${id}`, { method: 'DELETE' })
}

/** Set default / rename a key label. */
export async function updateKey(id: number, patch: KeyPatch): Promise<StoredKey> {
  return request<StoredKey>(`/keys/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  })
}
