'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { safeNextPath } from './paths'
import { useMe } from './queries'

/**
 * For /login and /register: once `me` has a value — already signed in (expired access cookie
 * but a valid refresh cookie, which proxy.ts can't see) or just signed in via setQueryData —
 * leave for `?next=` or the role's home. Returns true while leaving.
 */
export function useRedirectWhenSignedIn(): boolean {
  const router = useRouter()
  const { data: me } = useMe()

  useEffect(() => {
    if (!me) return
    // Read here, not with useSearchParams, which would push the form out of the static shell.
    const next = new URLSearchParams(window.location.search).get('next')
    router.replace(safeNextPath(next, me.role))
  }, [me, router])

  return me !== undefined
}
