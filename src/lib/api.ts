export class ApiError extends Error {
  status: number
  data: Record<string, unknown>

  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.data = data
  }
}

const API_BASE = (import.meta.env.VITE_DIRECT_API_URL ?? '').replace(/\/+$/, '')

let csrfToken = ''

export function setCsrfToken(token: string) {
  if (token) csrfToken = token
}

export function getCsrfTokenValue() {
  return csrfToken
}

async function request<T>(method: string, path: string, body?: unknown, isMultipart = false, retried = false): Promise<T> {
  const headers: Record<string, string> = {}
  if (csrfToken && method !== 'GET') {
    headers['X-CSRF-Token'] = csrfToken
  }
  if (!isMultipart && body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    credentials: 'include',
    headers,
    body: body === undefined ? undefined : isMultipart ? (body as FormData) : JSON.stringify(body),
  })

  const text = await res.text()
  let parsed: Record<string, unknown> = {}
  let parseError = false
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {}
  } catch {
    parseError = true
    parsed = { error: text || `Request failed (${res.status})` }
  }

  if (typeof parsed.csrfToken === 'string') {
    setCsrfToken(parsed.csrfToken)
  }

  if (
    !retried &&
    res.status === 403 &&
    method !== 'GET' &&
    typeof parsed.error === 'string' &&
    parsed.error.toLowerCase().includes('csrf')
  ) {
    await request('GET', '/api/auth/csrf', undefined, false, true).catch(() => {})
    return request<T>(method, path, body, isMultipart, true)
  }

  if (!res.ok || parseError) {
    const msg = parseError
      ? 'Server returned an unexpected non-JSON response.'
      : typeof parsed.error === 'string'
        ? parsed.error
        : `Request failed (${res.status})`
    throw new ApiError(msg, res.status, parsed)
  }

  return parsed as T
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body),
  del: <T>(path: string, body?: unknown) => request<T>('DELETE', path, body),
  upload: <T>(path: string, formData: FormData) => request<T>('POST', path, formData, true),
}
