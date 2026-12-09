import type { Metadata } from 'next'
import { Suspense } from 'react'
import { EditEvent } from '@/features/events/components/edit-event'
import { EventFormSkeleton } from '@/features/events/components/event-form-skeleton'

export const metadata: Metadata = { title: 'Edit event' }

export default function EditEventPage({ params }: PageProps<'/my-events/[id]/edit'>) {
  return (
    <main className="flex flex-col gap-6 p-8">
      <h1 className="text-2xl font-semibold">Edit event</h1>
      {/* params is runtime data (no generateStaticParams): read it inside Suspense. */}
      <Suspense fallback={<EventFormSkeleton />}>
        {params.then(({ id }) => (
          <EditEvent id={id} />
        ))}
      </Suspense>
    </main>
  )
}
