'use client'

import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Pagination, readPage } from '@/components/pagination'
import { Button } from '@/components/ui/button'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatDateTime, formatMoney } from '@/lib/format'
import { getErrorMessage } from '@/lib/form-errors'
import { cn } from '@/lib/utils'
import { useEvents } from '../queries'
import { EventStatus, type EventStatusValue } from '../types'
import { EventListSkeleton } from './event-list-skeleton'
import { EventStatusBadge, statusLabel } from './event-status-badge'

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
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Event</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Starts</TableHead>
                    <TableHead className="text-right">Items</TableHead>
                    <TableHead className="text-right">Total cost</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.data.map((event) => (
                    <TableRow key={event.id}>
                      <TableCell>
                        <Link
                          href={`/my-events/${event.id}`}
                          className="font-medium hover:underline"
                        >
                          {event.name}
                        </Link>
                        <div className="text-xs text-muted-foreground">{event.location}</div>
                      </TableCell>
                      <TableCell>
                        <EventStatusBadge status={event.status} />
                      </TableCell>
                      <TableCell>{formatDateTime(event.startAt)}</TableCell>
                      <TableCell className="text-right tabular-nums">{event.itemCount}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatMoney(event.totalCost)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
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
