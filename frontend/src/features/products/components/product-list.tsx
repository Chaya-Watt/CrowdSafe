'use client'

import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatMoney } from '@/lib/format'
import { getErrorMessage } from '@/lib/form-errors'
import { cn } from '@/lib/utils'
import { useProducts } from '../queries'
import { ProductImage } from './product-image'
import { ProductListSkeleton } from './product-list-skeleton'

const PAGE_SIZE = 10

type Filters = { page: number; q: string; includeInactive: boolean }

// The URL is the source of truth for filters: Back/Forward work and the link can be shared.
function readFilters(params: URLSearchParams): Filters {
  const page = Number.parseInt(params.get('page') ?? '', 10)
  return {
    page: Number.isInteger(page) && page >= 1 ? page : 1,
    q: params.get('q')?.trim() ?? '',
    includeInactive: params.get('includeInactive') === 'true',
  }
}

function toQueryString({ page, q, includeInactive }: Filters): string {
  const params = new URLSearchParams()
  if (page > 1) params.set('page', String(page))
  if (q) params.set('q', q)
  if (includeInactive) params.set('includeInactive', 'true')
  const query = params.toString()
  return query ? `?${query}` : ''
}

/** Admin product table. Must sit inside <Suspense>: it reads the URL with useSearchParams. */
export function ProductList() {
  const router = useRouter()
  const pathname = usePathname()
  const filters = readFilters(useSearchParams())
  const { data, error, isPending, isPlaceholderData, refetch } = useProducts({
    ...filters,
    pageSize: PAGE_SIZE,
  })

  const hrefFor = (changes: Partial<Filters>) =>
    `${pathname}${toQueryString({ ...filters, ...changes })}`

  // A new search or toggle starts again from page 1.
  const applyFilters = (changes: Partial<Filters>) => router.push(hrefFor({ ...changes, page: 1 }))

  if (isPending) return <ProductListSkeleton rows={PAGE_SIZE} />

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-4">
        <form
          role="search"
          className="flex w-full max-w-sm gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            const q = new FormData(e.currentTarget).get('q')
            applyFilters({ q: typeof q === 'string' ? q.trim() : '' })
          }}
        >
          {/* key: reset the box when the URL changes (e.g. Back button). */}
          <Input
            key={filters.q}
            name="q"
            type="search"
            defaultValue={filters.q}
            placeholder="Search products"
            aria-label="Search products"
          />
          <Button type="submit" variant="outline">
            Search
          </Button>
        </form>
        <Label className="ml-auto font-normal">
          <Switch
            checked={filters.includeInactive}
            onCheckedChange={(checked) => applyFilters({ includeInactive: checked })}
          />
          Show deleted
        </Label>
      </div>

      {error && !data ? (
        <div role="alert" className="flex items-center gap-3 rounded-lg border p-4 text-sm">
          <span>{getErrorMessage(error)}</span>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Try again
          </Button>
        </div>
      ) : data && data.data.length === 0 ? (
        <p className="rounded-lg border p-8 text-center text-sm text-muted-foreground">
          {filters.q ? `No products match "${filters.q}".` : 'No products yet.'}
        </p>
      ) : (
        data && (
          <>
            <div
              className={cn(
                'rounded-lg border transition-opacity',
                isPlaceholderData && 'opacity-60',
              )}
              aria-busy={isPlaceholderData}
            >
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead className="text-right">Unit price</TableHead>
                    <TableHead className="text-right">Stock</TableHead>
                    <TableHead>
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.data.map((product) => (
                    <TableRow key={product.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <ProductImage url={product.imageUrl} />
                          <Link
                            href={`/admin/products/${product.id}`}
                            className="font-medium hover:underline"
                          >
                            {product.name}
                          </Link>
                          {!product.isActive && <Badge variant="outline">Deleted</Badge>}
                        </div>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatMoney(product.unitPrice)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {product.totalStock}
                      </TableCell>
                      <TableCell className="text-right">
                        <Link
                          href={`/admin/products/${product.id}/edit`}
                          className={buttonVariants({ variant: 'ghost', size: 'sm' })}
                          aria-label={`Edit ${product.name}`}
                        >
                          Edit
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <Pagination
              page={filters.page}
              total={data.meta.total}
              shown={data.data.length}
              prevHref={hrefFor({ page: filters.page - 1 })}
              nextHref={hrefFor({ page: filters.page + 1 })}
            />
          </>
        )
      )}
    </div>
  )
}

function Pagination({
  page,
  total,
  shown,
  prevHref,
  nextHref,
}: {
  page: number
  total: number
  shown: number
  prevHref: string
  nextHref: string
}) {
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const first = (page - 1) * PAGE_SIZE + 1

  return (
    <nav aria-label="Pagination" className="flex items-center gap-2 text-sm">
      <span className="mr-auto text-muted-foreground">
        {shown > 0 ? `Showing ${first}–${first + shown - 1} of ${total}` : `${total} products`}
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
