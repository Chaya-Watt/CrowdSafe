import type { Metadata } from 'next'
import { EventForm } from '@/features/events/components/event-form'

export const metadata: Metadata = { title: 'New event' }

export default function NewEventPage() {
  return (
    <main className="flex flex-col gap-6 p-8">
      <h1 className="text-2xl font-semibold">New event</h1>
      <EventForm />
    </main>
  )
}
