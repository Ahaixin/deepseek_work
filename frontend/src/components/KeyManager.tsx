import { useEffect, useState } from 'react'
import type { StoredKey } from '../types'
import { bindKey, listKeys, unbindKey, updateKey } from '../api/keys'
import { useAuth } from '../store/auth'

/**
 * Key management:
 * - logged-in: bind multiple keys, set default, unbind (via /api/keys)
 * - guest: single API key input persisted to localStorage (sf_api_key)
 */
export default function KeyManager() {
  const { user, guestKey, setGuestKey } = useAuth()
  const isGuest = !user
  const [keys, setKeys] = useState<StoredKey[]>([])
  const [newKey, setNewKey] = useState('')
  const [label, setLabel] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const refresh = async () => {
    try {
      setKeys(await listKeys())
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载 key 失败')
    }
  }

  useEffect(() => {
    if (!isGuest) void refresh()
  }, [isGuest])

  if (isGuest) {
    return (
      <div className="key-manager">
        <h3 className="key-manager-title">API Key</h3>
        <label className="key-manager-field">
          访客 API key（仅保存在本机 localStorage）
          <input
            type="password"
            placeholder="sk-..."
            value={guestKey}
            onChange={(e) => setGuestKey(e.target.value)}
          />
        </label>
      </div>
    )
  }

  const handleBind = async () => {
    const key = newKey.trim()
    if (!key || busy) return
    setBusy(true)
    setError(null)
    try {
      await bindKey(key, label.trim() || undefined)
      setNewKey('')
      setLabel('')
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : '绑定失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="key-manager">
      <h3 className="key-manager-title">绑定的 API Key</h3>
      {keys.length === 0 && <p className="key-manager-empty">还没有绑定 key</p>}
      <ul className="key-list">
        {keys.map((k) => (
          <li key={k.id} className="key-item">
            <span className="key-label">
              {k.label}
              {k.is_default && <span className="key-default">默认</span>}
            </span>
            <span className="key-actions">
              {!k.is_default && (
                <button
                  type="button"
                  onClick={() => void updateKey(k.id, { is_default: true }).then(refresh)}
                >
                  设为默认
                </button>
              )}
              <button type="button" onClick={() => void unbindKey(k.id).then(refresh)}>
                解绑
              </button>
            </span>
          </li>
        ))}
      </ul>
      <div className="key-bind">
        <input
          type="password"
          aria-label="新 API key"
          placeholder="sk-..."
          value={newKey}
          onChange={(e) => setNewKey(e.target.value)}
        />
        <input
          type="text"
          aria-label="标签（可选）"
          placeholder="标签（可选）"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
        <button type="button" onClick={() => void handleBind()} disabled={busy || !newKey.trim()}>
          绑定
        </button>
      </div>
      {error && (
        <p className="key-manager-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
