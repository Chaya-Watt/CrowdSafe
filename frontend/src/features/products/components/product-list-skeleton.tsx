import { Skeleton } from '@/components/ui/skeleton'

export function ProductListSkeleton({ rows = 10 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading products">
      <Skeleton className="h-9 w-full max-w-sm" />
      <div className="flex flex-col gap-3 rounded-lg border p-3">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    </div>
  )
}
