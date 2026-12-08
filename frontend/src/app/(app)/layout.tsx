import { Suspense } from 'react'
import { AppHeaderSkeleton } from '@/components/layout/app-header-skeleton'
import { AuthGate } from '@/features/auth/components/auth-gate'

// Suspense: AuthGate reads usePathname, which cacheComponents can't prerender on dynamic routes.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<AppHeaderSkeleton />}>
      <AuthGate>{children}</AuthGate>
    </Suspense>
  )
}
