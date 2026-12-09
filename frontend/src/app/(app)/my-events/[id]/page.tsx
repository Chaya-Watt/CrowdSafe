import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { EventDetailSkeleton } from '@/features/events/components/event-detail-skeleton'
import { EventDetailView } from '@/features/events/components/event-detail-view'

export const metadata: Metadata = { title: 'Event' }

export default function MyEventPage({ params }: PageProps<'/my-events/[id]'>) {
  return (
    <main className="flex flex-col gap-6 p-8">
      <Link href="/my-events" className="text-sm text-muted-foreground hover:underline">
        ← My events
      </Link>
      {/* params is runtime data (no generateStaticParams): read it inside Suspense. */}
      <Suspense fallback={<EventDetailSkeleton />}>
        {params.then(({ id }) => (
          <EventDetailView id={id} view="customer" />
        ))}
      </Suspense>
    </main>
  )
}
