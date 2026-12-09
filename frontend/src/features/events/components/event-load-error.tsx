import Link from 'next/link'
import { ApiError } from '@/lib/api'
import { getErrorMessage } from '@/lib/form-errors'

/** Shown when an event page can't load its event. */
export function EventLoadError({ error }: { error: Error }) {
  // 404 also covers someone else's event (the backend hides it); 400 = the id isn't a UUID.
  const missing = error instanceof ApiError && (error.status === 404 || error.status === 400)
  return (
    <div className="flex flex-col items-start gap-3">
      <p role="alert" className="text-sm text-destructive">
        {missing ? 'Event not found.' : getErrorMessage(error)}
      </p>
      <Link href="/my-events" className="text-sm underline underline-offset-4">
        Back to my events
      </Link>
    </div>
  )
}
