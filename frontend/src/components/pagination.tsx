import Link from 'next/link'
import { Button, buttonVariants } from '@/components/ui/button'

/** Prev/next links for a URL-driven list (the page lives in the search params). */
export function Pagination({
  page,
  pageSize,
  total,
  shown,
  noun,
  prevHref,
  nextHref,
}: {
  page: number
  pageSize: number
  total: number
  /** Rows on this page. */
  shown: number
  /** Plural, for the empty count: "0 events". */
  noun: string
  prevHref: string
  nextHref: string
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const first = (page - 1) * pageSize + 1

  return (
    <nav aria-label="Pagination" className="flex items-center gap-2 text-sm">
      <span className="mr-auto text-muted-foreground">
        {shown > 0 ? `Showing ${first}–${first + shown - 1} of ${total}` : `${total} ${noun}`}
      </span>
      <span className="text-muted-foreground">
        Page {page} of {totalPages}
      </span>
      <PageLink href={prevHref} disabled={page <= 1}>
        Previous
      </PageLink>
      <PageLink href={nextHref} disabled={page >= totalPages}>
        Next
      </PageLink>
    </nav>
  )
}

// A link (prefetchable, opens in a new tab) when enabled, a disabled button otherwise.
function PageLink({
  href,
  disabled,
  children,
}: {
  href: string
  disabled: boolean
  children: React.ReactNode
}) {
  if (disabled) {
    return (
      <Button variant="outline" size="sm" disabled>
        {children}
      </Button>
    )
  }
  return (
    <Link href={href} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
      {children}
    </Link>
  )
}

/** `?page=` from the URL: anything that isn't a whole number ≥ 1 means page 1. */
export function readPage(params: URLSearchParams): number {
  const page = Number.parseInt(params.get('page') ?? '', 10)
  return Number.isInteger(page) && page >= 1 ? page : 1
}
