import type { Metadata } from 'next'
import { Suspense } from 'react'
import { EventListSkeleton } from '@/features/events/components/event-list-skeleton'
import { ManageEventList } from '@/features/events/components/manage-event-list'

export const metadata: Metadata = { title: 'Event queue' }

export default function ManageEventsPage() {
  return (
    <main className="flex flex-col gap-6 p-8">
      <h1 className="text-2xl font-semibold">Event queue</h1>
      {/* ManageEventList reads the URL (useSearchParams), so it must render inside Suspense. */}
      <Suspense fallback={<EventListSkeleton />}>
        <ManageEventList />
      </Suspense>
    </main>
  )
}
