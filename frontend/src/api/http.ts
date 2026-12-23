const TOKEN_STORAGE = 'token'

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE)
}

export function setToken(token: string): void {
  localStorage.setItem(TOKEN_STORAGE, token)
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_STORAGE)
}

/**
 * fetch wrapper that injects the JWT into the Authorization header
 * and parses JSON responses, throwing on non-2xx.
 */
export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  headers.set('Accept', 'application/json')
  if (init?.body !== undefined) {
    headers.set('Content-Type', 'application/json')
  }
  const token = getToken()
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const res = await fetch(`/api${path}`, { ...init, headers })
  if (!res.ok) {
    let detail = res.statusText
    try {
      const body = await res.json()
      detail = body.detail ?? body.message ?? detail
    } catch {
      // ignore non-JSON error body
    }
    throw new ApiError(res.status, detail)
  }
  if (res.status === 204) {
    return undefined as T
  }
  return (await res.json()) as T
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}
