import Link from 'next/link'
import { ApiError } from '@/lib/api'
import { getErrorMessage } from '@/lib/form-errors'

/** Shown when an event page can't load its event. */
export function EventLoadError({
  error,
  backHref,
  backLabel,
}: {
  error: Error
  backHref: string
  backLabel: string
}) {
  // 404 also covers someone else's event, or a draft for staff (the backend hides both);
  // 400 = the id isn't a UUID.
  const missing = error instanceof ApiError && (error.status === 404 || error.status === 400)
  return (
    <div className="flex flex-col items-start gap-3">
      <p role="alert" className="text-sm text-destructive">
        {missing ? 'Event not found.' : getErrorMessage(error)}
      </p>
      <Link href={backHref} className="text-sm underline underline-offset-4">
        {backLabel}
      </Link>
    </div>
  )
}
