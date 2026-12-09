import { Skeleton } from '@/components/ui/skeleton'

export function EventListSkeleton({ rows = 10 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading events">
      <Skeleton className="h-8 w-40" />
      <div className="flex flex-col gap-3 rounded-lg border p-3">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    </div>
  )
}
