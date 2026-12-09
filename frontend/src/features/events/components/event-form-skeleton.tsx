import { Skeleton } from '@/components/ui/skeleton'

export function EventFormSkeleton() {
  return (
    <div className="flex max-w-3xl flex-col gap-7" aria-busy="true" aria-label="Loading event">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex flex-col gap-3">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-9 w-full" />
        </div>
      ))}
      <Skeleton className="h-9 w-40" />
    </div>
  )
}
