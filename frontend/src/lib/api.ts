// Browser-only HTTP client for the Express API (same origin via Next.js rewrites).
// Module state (the shared refresh promise) must never live on the server, where it would span users.
import 'client-only'

export type ApiResponse<T> = { data: T }
export type PageMeta = { page: number; pageSize: number; total: number }
export type PaginatedResponse<T> = { data: T[]; meta: PageMeta }

type ErrorBody = { error: { code: string; message: string; details?: unknown } }

export class ApiError extends Error {
  override readonly name = 'ApiError'

  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
    /** Seconds to wait, from the `Retry-After` header (429). */
    readonly retryAfter?: number,
  ) {
    super(message)
  }
}

export type ApiFetchOptions = Omit<RequestInit, 'body'> & { body?: unknown }

// UNAUTHORIZED: the browser already dropped the expired access cookie (maxAge = token TTL).
// TOKEN_EXPIRED: the cookie was still sent but the JWT has expired.
const REFRESHABLE_CODES = new Set(['UNAUTHORIZED', 'TOKEN_EXPIRED'])

/**
 * Calls `/api/...` and returns the parsed JSON body (`undefined` for 204).
 * On an expired session it refreshes once and retries once.
 * @throws ApiError for non-2xx responses (status 0 = network error); AbortError passes through.
 */
export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const res = await send(path, options)
  if (res.ok) return parseBody<T>(res)

  const error = await toApiError(res)
  if (error.status !== 401 || !REFRESHABLE_CODES.has(error.code)) throw error

  await refreshSession()
  const retry = await send(path, options)
  if (retry.ok) return parseBody<T>(retry)
  throw await toApiError(retry)
}

let refreshing: Promise<void> | null = null

// Single-flight: concurrent 401s share one refresh, otherwise the second call would
// present an already-rotated token and trip reuse detection.
function refreshSession(): Promise<void> {
  refreshing ??= doRefresh().finally(() => {
    refreshing = null
  })
  return refreshing
}

async function doRefresh(): Promise<void> {
  const res = await send('/api/auth/refresh', { method: 'POST' })
  if (res.ok) return
  const error = await toApiError(res)
  // Another tab rotated the token moments ago; its response already set the new cookies.
  if (error.code === 'REFRESH_CONFLICT') return
  throw error
}

async function send(path: string, { body, headers, ...init }: ApiFetchOptions): Promise<Response> {
  const requestHeaders = new Headers(headers)
  requestHeaders.set('Accept', 'application/json')
  if (body !== undefined) requestHeaders.set('Content-Type', 'application/json')

  try {
    return await fetch(path, {
      ...init,
      headers: requestHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server')
  }
}

async function parseBody<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T
  try {
    return (await res.json()) as T
  } catch {
    throw new ApiError(res.status, 'INVALID_RESPONSE', 'Unexpected response from the server')
  }
}

async function toApiError(res: Response): Promise<ApiError> {
  const body: unknown = await res.json().catch(() => null)
  const retryAfter = Number(res.headers.get('Retry-After')) || undefined

  if (isErrorBody(body)) {
    const { code, message, details } = body.error
    return new ApiError(res.status, code, message, details, retryAfter)
  }
  // Not from Express, e.g. the proxy failing to reach the backend.
  return new ApiError(
    res.status,
    'UNEXPECTED_RESPONSE',
    `Request failed with status ${res.status}`,
    undefined,
    retryAfter,
  )
}

function isErrorBody(body: unknown): body is ErrorBody {
  if (typeof body !== 'object' || body === null || !('error' in body)) return false
  const { error } = body
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string' &&
    'message' in error &&
    typeof error.message === 'string'
  )
}
