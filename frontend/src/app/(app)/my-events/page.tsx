import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { buttonVariants } from '@/components/ui/button'
import { EventList } from '@/features/events/components/event-list'
import { EventListSkeleton } from '@/features/events/components/event-list-skeleton'

export const metadata: Metadata = { title: 'My events' }

export default function MyEventsPage() {
  return (
    <main className="flex flex-col gap-6 p-8">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">My events</h1>
        <Link href="/my-events/new" className={buttonVariants()}>
          New event
        </Link>
      </div>
      {/* EventList reads the URL (useSearchParams), so it must render inside Suspense. */}
      <Suspense fallback={<EventListSkeleton />}>
        <EventList />
      </Suspense>
    </main>
  )
}
