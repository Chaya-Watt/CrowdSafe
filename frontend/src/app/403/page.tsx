import type { Metadata } from 'next'
import Link from 'next/link'
import { buttonVariants } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Access denied' }

export default function ForbiddenPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-2xl font-semibold">Access denied</h1>
      <p className="text-muted-foreground">You don&apos;t have permission to view this page.</p>
      {/* "/" is routed to the role's home by proxy.ts. */}
      <Link href="/" className={buttonVariants({ variant: 'outline' })}>
        Go to home
      </Link>
    </main>
  )
}
