import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { EventDetailSkeleton } from '@/features/events/components/event-detail-skeleton'
import { EventDetailView } from '@/features/events/components/event-detail-view'

export const metadata: Metadata = { title: 'Review event' }

export default function ManageEventPage({ params }: PageProps<'/manage/events/[id]'>) {
  return (
    <main className="flex flex-col gap-6 p-8">
      <Link href="/manage/events" className="text-sm text-muted-foreground hover:underline">
        ← Event queue
      </Link>
      {/* params is runtime data (no generateStaticParams): read it inside Suspense. */}
      <Suspense fallback={<EventDetailSkeleton />}>
        {params.then(({ id }) => (
          <EventDetailView id={id} view="staff" />
        ))}
      </Suspense>
    </main>
  )
}
