'use client'

import { usePathname, useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { AppHeader } from '@/components/layout/app-header'
import { AppHeaderSkeleton } from '@/components/layout/app-header-skeleton'
import { Button } from '@/components/ui/button'
import { getErrorMessage } from '@/lib/form-errors'
import { canAccess } from '../paths'
import { useMe } from '../queries'
import { isUnauthorized, redirectToLogin } from '../session'

/**
 * Client-side gate for signed-in pages. Covers what proxy.ts can't see (an expired access
 * cookie with a valid refresh cookie): useMe goes through apiFetch, which refreshes.
 * Re-renders on every pathname change, so the role is re-checked on each navigation.
 *
 * Always renders `children`: cacheComponents must render every segment to validate instant
 * navigation. Safe because page data comes from the API, which enforces auth and roles.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const { data: user, error, refetch } = useMe()
  const forbidden = user !== undefined && !canAccess(user.role, pathname)

  // A 401 from any other request makes the QueryClient re-fetch `me` (providers.tsx),
  // so an ended session always lands here.
  useEffect(() => {
    if (isUnauthorized(error)) redirectToLogin()
    else if (forbidden) router.replace('/403')
  }, [error, forbidden, router])

  // Network or server error (not a 401): the session may still be fine, so offer a retry.
  const showError = error !== null && !isUnauthorized(error)

  return (
    <div className="flex flex-1 flex-col">
      {user ? <AppHeader user={user} /> : <AppHeaderSkeleton />}
      {showError && (
        <div
          role="alert"
          className="flex items-center justify-center gap-3 border-b bg-destructive/10 px-6 py-2 text-sm"
        >
          <span>{getErrorMessage(error)}</span>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Try again
          </Button>
        </div>
      )}
      {children}
    </div>
  )
}
