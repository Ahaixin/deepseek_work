import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import { clearToken, getToken, request, setToken } from '../api/http'
import type { AuthResponse, User } from '../types'
import { getGuestKey, setGuestKey as persistGuestKey } from './guest'

interface AuthContextValue {
  user: User | null
  token: string | null
  login: (username: string, password: string) => Promise<void>
  register: (username: string, password: string) => Promise<void>
  logout: () => void
  guestKey: string
  setGuestKey: (key: string) => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

async function authenticate(path: string, username: string, password: string): Promise<User> {
  const data = await request<AuthResponse>(path, {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  })
  setToken(data.access_token)
  return data.user
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [token, setTokenState] = useState<string | null>(getToken())
  const [guestKey, setGuestKeyState] = useState<string>(getGuestKey())

  // Restore the account from /auth/me after a page refresh with a stored token.
  useEffect(() => {
    const currentToken = getToken()
    if (!currentToken) return
    let cancelled = false
    request<User>('/auth/me')
      .then((me) => {
        if (!cancelled) setUser(me)
      })
      .catch(() => {
        // stale/invalid token: drop it
        if (!cancelled) clearToken()
      })
    return () => {
      cancelled = true
    }
  }, [])

  const login = async (username: string, password: string) => {
    const u = await authenticate('/auth/login', username, password)
    setTokenState(getToken())
    setUser(u)
  }

  const register = async (username: string, password: string) => {
    const u = await authenticate('/auth/register', username, password)
    setTokenState(getToken())
    setUser(u)
  }

  const logout = () => {
    clearToken()
    setTokenState(null)
    setUser(null)
  }

  const setGuestKey = (key: string) => {
    persistGuestKey(key)
    setGuestKeyState(key)
  }

  const value: AuthContextValue = {
    user,
    token,
    login,
    register,
    logout,
    guestKey,
    setGuestKey,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
