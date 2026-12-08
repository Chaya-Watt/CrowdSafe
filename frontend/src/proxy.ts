// Optimistic page redirects from the access-token cookie, for UX only: the backend verifies
// the token and the role on every API call (see docs/notes.md).
import { decodeJwt } from 'jose'
import { type NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { canAccess, homePathFor, isGuestOnlyPath } from '@/features/auth/paths'
import { type Role, UserRole } from '@/features/auth/types'

// Must match ACCESS_TOKEN_COOKIE in backend/src/modules/auth/auth.cookies.ts.
const ACCESS_TOKEN_COOKIE = 'access_token'

const claimsSchema = z.object({ role: z.enum(UserRole), exp: z.number() })

// Decoded, not verified: the frontend has no JWT secret. A forged token only changes which
// page shell is shown; every API call behind it is still rejected by the backend.
function readRole(token: string | undefined): Role | null {
  if (!token) return null
  try {
    const { role, exp } = claimsSchema.parse(decodeJwt(token))
    return exp * 1000 > Date.now() ? role : null
  } catch {
    return null
  }
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const role = readRole(request.cookies.get(ACCESS_TOKEN_COOKIE)?.value)
  const redirect = (path: string) => NextResponse.redirect(new URL(path, request.url))

  if (pathname === '/') return redirect(role ? homePathFor(role) : '/login')

  // No usable access cookie (the browser drops it after 15 min). The refresh cookie is
  // scoped to /api/auth so it never reaches this proxy: let AuthGate refresh and decide.
  if (!role) return NextResponse.next()

  if (isGuestOnlyPath(pathname)) return redirect(homePathFor(role))
  if (!canAccess(role, pathname)) return redirect('/403')
  return NextResponse.next()
}

export const config = {
  // Pages only: skip API calls (proxied to Express), Next internals and static files.
  matcher: ['/((?!api/|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)'],
}
