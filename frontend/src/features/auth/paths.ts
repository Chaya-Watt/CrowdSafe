// Route access rules shared by proxy.ts (optimistic redirect) and AuthGate (client check).
// UX only: the backend enforces roles on every API call.
import { UserRole, type Role } from './types'

type RoleRule = { prefix: string; roles: readonly Role[] }

// First match wins: put a more specific prefix before its parent (e.g. /manage/x before /manage).
const ROLE_RULES: readonly RoleRule[] = [
  { prefix: '/my-events', roles: [UserRole.CUSTOMER] },
  { prefix: '/manage', roles: [UserRole.STAFF, UserRole.ADMIN] },
  { prefix: '/admin', roles: [UserRole.ADMIN] },
]

const GUEST_ONLY_PATHS = ['/login', '/register']

function isUnder(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`)
}

export function homePathFor(role: Role): string {
  return role === UserRole.CUSTOMER ? '/my-events' : '/manage/events'
}

/** Pages for signed-out users; signed-in users are sent home instead. */
export function isGuestOnlyPath(pathname: string): boolean {
  return GUEST_ONLY_PATHS.some((path) => isUnder(pathname, path))
}

/** Paths outside the role prefixes are open to every role. */
export function canAccess(role: Role, pathname: string): boolean {
  const rule = ROLE_RULES.find((r) => isUnder(pathname, r.prefix))
  return !rule || rule.roles.includes(role)
}

/**
 * Where to go after login: `next` only if it is a same-origin path this role may open,
 * otherwise the role's home. Prevents open redirects such as `?next=//evil.com`.
 */
export function safeNextPath(next: string | null, role: Role): string {
  if (!next?.startsWith('/')) return homePathFor(role)

  // Check the parsed result, not the raw string: browsers read `/\evil.com` as `//evil.com`,
  // and `/..//evil.com` normalises to the path `//evil.com` (still protocol-relative).
  // `.invalid` is a reserved TLD that never resolves; the base is only used for parsing.
  const base = 'http://internal.invalid'
  const url = new URL(next, base)
  if (url.origin !== base || url.pathname.startsWith('//')) return homePathFor(role)
  if (isGuestOnlyPath(url.pathname) || !canAccess(role, url.pathname)) return homePathFor(role)

  return `${url.pathname}${url.search}`
}
