'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Pagination, readPage } from '@/components/pagination'
import { Button } from '@/components/ui/button'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { getErrorMessage } from '@/lib/form-errors'
import { cn } from '@/lib/utils'
import { useEvents } from '../queries'
import { EventStatus, type EventStatusValue } from '../types'
import { EventListSkeleton } from './event-list-skeleton'
import { statusLabel } from './event-status-badge'
import { EventTable } from './event-table'

const PAGE_SIZE = 10
const STATUSES = Object.values(EventStatus)

type Filters = { page: number; status?: EventStatusValue }

// The URL is the source of truth: Back/Forward work and the link can be shared.
function readFilters(params: URLSearchParams): Filters {
  const status = params.get('status')
  return {
    page: readPage(params),
    // Ignore an unknown ?status= instead of sending it (the backend would answer 400).
    status: STATUSES.find((value) => value === status),
  }
}

function toQueryString({ page, status }: Filters): string {
  const params = new URLSearchParams()
  if (page > 1) params.set('page', String(page))
  if (status) params.set('status', status)
  const query = params.toString()
  return query ? `?${query}` : ''
}

/** The customer's own events (the backend scopes the list). Must sit inside <Suspense>. */
export function EventList() {
  const router = useRouter()
  const pathname = usePathname()
  const filters = readFilters(useSearchParams())
  const { data, error, isPending, isPlaceholderData, refetch } = useEvents({
    ...filters,
    pageSize: PAGE_SIZE,
  })

  const hrefFor = (changes: Partial<Filters>) =>
    `${pathname}${toQueryString({ ...filters, ...changes })}`

  if (isPending) return <EventListSkeleton rows={PAGE_SIZE} />

  return (
    <div className="flex flex-col gap-4">
      <NativeSelect
        aria-label="Filter by status"
        value={filters.status ?? ''}
        // A new filter starts again from page 1.
        onChange={(e) =>
          router.push(
            hrefFor({
              page: 1,
              status: STATUSES.find((value) => value === e.target.value),
            }),
          )
        }
      >
        <NativeSelectOption value="">All statuses</NativeSelectOption>
        {STATUSES.map((status) => (
          <NativeSelectOption key={status} value={status}>
            {statusLabel(status)}
          </NativeSelectOption>
        ))}
      </NativeSelect>

      {error && !data ? (
        <div role="alert" className="flex items-center gap-3 rounded-lg border p-4 text-sm">
          <span>{getErrorMessage(error)}</span>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Try again
          </Button>
        </div>
      ) : data && data.data.length === 0 ? (
        <p className="rounded-lg border p-8 text-center text-sm text-muted-foreground">
          {filters.status
            ? `No events are ${statusLabel(filters.status).toLowerCase()}.`
            : 'No events yet. Create one to request equipment.'}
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
              <EventTable events={data.data} hrefFor={(id) => `/my-events/${id}`} />
            </div>
            <Pagination
              page={filters.page}
              pageSize={PAGE_SIZE}
              total={data.meta.total}
              shown={data.data.length}
              noun="events"
              prevHref={hrefFor({ page: filters.page - 1 })}
              nextHref={hrefFor({ page: filters.page + 1 })}
            />
          </>
        )
      )}
    </div>
  )
}
