import { ApiError } from '@/lib/api'

/** apiFetch has already tried a refresh, so a 401 means the session is gone. */
export function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401
}

/** Full reload to /login?next=<current page>, so nothing from the old session stays in memory. */
export function redirectToLogin(): void {
  const { pathname, search } = window.location
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- reload is intended
  window.location.assign(`/login?next=${encodeURIComponent(pathname + search)}`)
}
