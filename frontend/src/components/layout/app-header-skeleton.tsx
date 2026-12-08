import { Skeleton } from '@/components/ui/skeleton'

export function AppHeaderSkeleton() {
  return (
    <header className="flex h-14 items-center justify-between border-b px-6" aria-busy="true">
      <Skeleton className="h-5 w-28" />
      <Skeleton className="h-8 w-40" />
    </header>
  )
}
