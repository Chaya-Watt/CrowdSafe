'use client'

import Link from 'next/link'
import { useEvent } from '../queries'
import { EventAction } from '../types'
import { EventForm } from './event-form'
import { EventFormSkeleton } from './event-form-skeleton'
import { EventLoadError } from './event-load-error'

export function EditEvent({ id }: { id: string }) {
  const { data: event, error, isPending } = useEvent(id)

  if (isPending) return <EventFormSkeleton />
  if (error) {
    return <EventLoadError error={error} backHref="/my-events" backLabel="Back to my events" />
  }
  // The backend decides (allowedActions): e.g. staff started reviewing it after the link was opened.
  if (!event.allowedActions.includes(EventAction.EDIT)) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm">This event can&apos;t be edited anymore.</p>
        <Link href={`/my-events/${event.id}`} className="text-sm underline underline-offset-4">
          Back to the event
        </Link>
      </div>
    )
  }
  // Defaults are read once: a background refetch must not wipe what the customer is typing.
  return <EventForm event={event} />
}
