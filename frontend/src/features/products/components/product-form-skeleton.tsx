import { Skeleton } from '@/components/ui/skeleton'

export function ProductFormSkeleton() {
  return (
    <div className="flex max-w-xl flex-col gap-7" aria-busy="true" aria-label="Loading product">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="flex flex-col gap-3">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-9 w-full" />
        </div>
      ))}
      <Skeleton className="h-9 w-32" />
    </div>
  )
}
