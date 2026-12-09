import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, apiFetch } from './api'

const REFRESH = '/api/auth/refresh'

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  // Clears recorded calls and queued responses left over from the previous test.
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

function apiError(status: number, code: string, message = code): Response {
  return json(status, { error: { code, message } })
}

const calledPaths = () => fetchMock.mock.calls.map(([path]) => path)

// Resolves only when the test says so: lets the test decide the order of async events
// instead of hoping timers line up.
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => (resolve = res))
  return { promise, resolve }
}

describe('apiFetch: requests and responses', () => {
  it('sends JSON and returns the parsed body', async () => {
    fetchMock.mockResolvedValueOnce(json(201, { data: { id: '1' } }))

    await expect(
      apiFetch('/api/events', { method: 'POST', body: { name: 'Expo' } }),
    ).resolves.toEqual({ data: { id: '1' } })

    const [path, init] = fetchMock.mock.calls[0]!
    const headers = new Headers(init?.headers)
    expect(path).toBe('/api/events')
    expect(init?.method).toBe('POST')
    expect(init?.body).toBe('{"name":"Expo"}')
    expect(headers.get('Content-Type')).toBe('application/json')
    expect(headers.get('Accept')).toBe('application/json')
  })

  it('sends no body or Content-Type for a GET', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: [] }))
    await apiFetch('/api/events')

    const init = fetchMock.mock.calls[0]![1]
    expect(init?.body).toBeUndefined()
    expect(new Headers(init?.headers).has('Content-Type')).toBe(false)
  })

  it('returns undefined for 204 No Content', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    await expect(apiFetch('/api/events/1', { method: 'DELETE' })).resolves.toBeUndefined()
  })

  it('throws INVALID_RESPONSE when a 2xx body is not JSON', async () => {
    fetchMock.mockResolvedValueOnce(new Response('<html>', { status: 200 }))
    await expect(apiFetch('/api/events')).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
})

describe('apiFetch: errors', () => {
  it('turns an Express error body into an ApiError', async () => {
    const details = { formErrors: [], fieldErrors: { name: ['Required'] } }
    fetchMock.mockResolvedValueOnce(
      json(400, { error: { code: 'VALIDATION_ERROR', message: 'Invalid request body', details } }),
    )

    const error = await apiFetch('/api/events').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid request body',
      details,
    })
  })

  it('reads Retry-After on 429', async () => {
    fetchMock.mockResolvedValueOnce(
      json(
        429,
        { error: { code: 'TOO_MANY_REQUESTS', message: 'Slow down' } },
        { 'Retry-After': '120' },
      ),
    )
    await expect(apiFetch('/api/auth/login')).rejects.toMatchObject({
      status: 429,
      retryAfter: 120,
    })
  })

  it('throws UNEXPECTED_RESPONSE for a body that did not come from Express', async () => {
    fetchMock.mockResolvedValueOnce(new Response('Bad Gateway', { status: 502 }))
    await expect(apiFetch('/api/events')).rejects.toMatchObject({
      status: 502,
      code: 'UNEXPECTED_RESPONSE',
    })
  })

  it('throws status 0 NETWORK_ERROR when fetch itself fails', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    await expect(apiFetch('/api/events')).rejects.toMatchObject({
      status: 0,
      code: 'NETWORK_ERROR',
    })
  })

  it('lets AbortError through so callers (e.g. TanStack Query) can tell a cancel from a failure', async () => {
    const abort = new DOMException('The operation was aborted.', 'AbortError')
    fetchMock.mockRejectedValueOnce(abort)
    await expect(apiFetch('/api/events')).rejects.toBe(abort)
  })

  it.each([
    [401, 'INVALID_CREDENTIALS'],
    [401, 'INVALID_TOKEN'],
    [403, 'FORBIDDEN'],
  ])('does not refresh on %s %s', async (status, code) => {
    fetchMock.mockResolvedValueOnce(apiError(status, code))
    await expect(apiFetch('/api/events')).rejects.toMatchObject({ status, code })
    expect(calledPaths()).toEqual(['/api/events'])
  })
})

describe('apiFetch: refresh on an expired session', () => {
  it.each(['UNAUTHORIZED', 'TOKEN_EXPIRED'])(
    'on 401 %s refreshes once and retries the request',
    async (code) => {
      fetchMock
        .mockResolvedValueOnce(apiError(401, code))
        .mockResolvedValueOnce(new Response(null, { status: 204 }))
        .mockResolvedValueOnce(json(200, { data: 'ok' }))

      await expect(apiFetch('/api/events')).resolves.toEqual({ data: 'ok' })
      expect(calledPaths()).toEqual(['/api/events', REFRESH, '/api/events'])
    },
  )

  it('retries the original request with the same method and body', async () => {
    fetchMock
      .mockResolvedValueOnce(apiError(401, 'TOKEN_EXPIRED'))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json(200, { data: 'ok' }))

    await apiFetch('/api/events', { method: 'PATCH', body: { name: 'New' } })

    const retry = fetchMock.mock.calls[2]![1]
    expect(retry?.method).toBe('PATCH')
    expect(retry?.body).toBe('{"name":"New"}')
  })

  it('treats 409 REFRESH_CONFLICT as success: another tab already rotated the token', async () => {
    fetchMock
      .mockResolvedValueOnce(apiError(401, 'TOKEN_EXPIRED'))
      .mockResolvedValueOnce(apiError(409, 'REFRESH_CONFLICT'))
      .mockResolvedValueOnce(json(200, { data: 'ok' }))

    await expect(apiFetch('/api/events')).resolves.toEqual({ data: 'ok' })
  })

  it('throws the refresh error and does not retry when refresh fails', async () => {
    fetchMock
      .mockResolvedValueOnce(apiError(401, 'TOKEN_EXPIRED'))
      .mockResolvedValueOnce(apiError(401, 'INVALID_REFRESH_TOKEN'))

    await expect(apiFetch('/api/events')).rejects.toMatchObject({
      status: 401,
      code: 'INVALID_REFRESH_TOKEN',
    })
    expect(calledPaths()).toEqual(['/api/events', REFRESH])
  })

  it('retries only once: a second 401 is thrown, not refreshed again', async () => {
    fetchMock
      .mockResolvedValueOnce(apiError(401, 'TOKEN_EXPIRED'))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(apiError(401, 'TOKEN_EXPIRED'))

    await expect(apiFetch('/api/events')).rejects.toMatchObject({ status: 401 })
    expect(calledPaths()).toEqual(['/api/events', REFRESH, '/api/events'])
  })

  it('single-flight: concurrent 401s share one refresh', async () => {
    const refresh = deferred<Response>()
    let refreshed = false
    fetchMock.mockImplementation((path) => {
      if (path === REFRESH) return refresh.promise
      return Promise.resolve(refreshed ? json(200, { data: path }) : apiError(401, 'TOKEN_EXPIRED'))
    })

    const paths = ['/api/a', '/api/b', '/api/c', '/api/d']
    const results = Promise.all(paths.map((path) => apiFetch(path)))

    // Let every request get its 401 and join the pending refresh before it completes.
    await vi.waitFor(() => expect(calledPaths()).toContain(REFRESH))
    await new Promise((resolve) => setTimeout(resolve, 0))
    refreshed = true
    refresh.resolve(new Response(null, { status: 204 }))

    await expect(results).resolves.toEqual(paths.map((path) => ({ data: path })))
    expect(calledPaths().filter((path) => path === REFRESH)).toHaveLength(1)
    expect(fetchMock).toHaveBeenCalledTimes(4 + 1 + 4)
  })

  it('starts a new refresh for a 401 that arrives after the previous refresh finished', async () => {
    fetchMock
      .mockResolvedValueOnce(apiError(401, 'TOKEN_EXPIRED'))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json(200, { data: 1 }))
      .mockResolvedValueOnce(apiError(401, 'TOKEN_EXPIRED'))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json(200, { data: 2 }))

    await apiFetch('/api/events')
    await apiFetch('/api/events')

    expect(calledPaths().filter((path) => path === REFRESH)).toHaveLength(2)
  })
})
