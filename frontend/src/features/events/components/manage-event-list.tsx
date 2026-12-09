'use client'

import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Pagination, readPage } from '@/components/pagination'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  NativeSelect,
  NativeSelectOptGroup,
  NativeSelectOption,
} from '@/components/ui/native-select'
import { useStaff } from '@/features/users/queries'
import { bangkokDateToIso } from '@/lib/datetime'
import { getErrorMessage } from '@/lib/form-errors'
import { cn } from '@/lib/utils'
import { useEvents } from '../queries'
import { EventStatus, type EventStatusValue } from '../types'
import { EventListSkeleton } from './event-list-skeleton'
import { statusLabel } from './event-status-badge'
import { EventTable } from './event-table'

const PAGE_SIZE = 10
// Staff never see drafts (the backend hides them), so there is nothing to filter by.
const STATUSES = Object.values(EventStatus).filter((status) => status !== EventStatus.DRAFT)
const DATE = /^\d{4}-\d{2}-\d{2}$/

type Filters = {
  page: number
  status?: EventStatusValue
  assignee?: string
  /** Bangkok dates as "YYYY-MM-DD", both included. */
  from?: string
  to?: string
  q: string
}

// The URL is the source of truth: Back/Forward work and a filtered queue can be shared.
function readFilters(params: URLSearchParams): Filters {
  const status = params.get('status')
  const date = (key: string) => {
    const value = params.get(key)
    return value && DATE.test(value) && bangkokDateToIso(value) ? value : undefined
  }
  return {
    page: readPage(params),
    status: STATUSES.find((value) => value === status),
    assignee: params.get('assignee') || undefined,
    from: date('from'),
    to: date('to'),
    q: params.get('q')?.trim() ?? '',
  }
}

function toQueryString({ page, ...filters }: Filters): string {
  const params = new URLSearchParams()
  if (page > 1) params.set('page', String(page))
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value)
  }
  const query = params.toString()
  return query ? `?${query}` : ''
}

/** The staff/admin event queue. Must sit inside <Suspense>: it reads the URL. */
export function ManageEventList() {
  const router = useRouter()
  const pathname = usePathname()
  const filters = readFilters(useSearchParams())
  const staff = useStaff()
  const { data, error, isPending, isPlaceholderData, refetch } = useEvents({
    page: filters.page,
    pageSize: PAGE_SIZE,
    status: filters.status,
    assignee: filters.assignee,
    q: filters.q || undefined,
    // The "to" day is included: the range ends at the next Bangkok midnight.
    from: filters.from && bangkokDateToIso(filters.from),
    to: filters.to && bangkokDateToIso(filters.to, 1),
  })

  const hrefFor = (changes: Partial<Filters>) =>
    `${pathname}${toQueryString({ ...filters, ...changes })}`
  // A new filter starts again from page 1.
  const applyFilters = (changes: Partial<Filters>) => router.push(hrefFor({ ...changes, page: 1 }))
  const filtered = Boolean(
    filters.status || filters.assignee || filters.from || filters.to || filters.q,
  )

  if (isPending) return <EventListSkeleton rows={PAGE_SIZE} />

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <form
          role="search"
          className="flex w-full max-w-xs gap-2"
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
            placeholder="Event, place or customer"
            aria-label="Search events"
          />
          <Button type="submit" variant="outline">
            Search
          </Button>
        </form>

        <NativeSelect
          aria-label="Filter by status"
          value={filters.status ?? ''}
          onChange={(e) =>
            applyFilters({ status: STATUSES.find((value) => value === e.target.value) })
          }
        >
          <NativeSelectOption value="">All statuses</NativeSelectOption>
          {STATUSES.map((status) => (
            <NativeSelectOption key={status} value={status}>
              {statusLabel(status)}
            </NativeSelectOption>
          ))}
        </NativeSelect>

        <NativeSelect
          aria-label="Filter by assignee"
          value={filters.assignee ?? ''}
          onChange={(e) => applyFilters({ assignee: e.target.value || undefined })}
        >
          <NativeSelectOption value="">Anyone</NativeSelectOption>
          <NativeSelectOption value="me">Assigned to me</NativeSelectOption>
          <NativeSelectOption value="unassigned">Unassigned</NativeSelectOption>
          {staff.data && (
            <NativeSelectOptGroup label="Staff">
              {staff.data.map((member) => (
                <NativeSelectOption key={member.id} value={member.id}>
                  {member.name}
                </NativeSelectOption>
              ))}
            </NativeSelectOptGroup>
          )}
        </NativeSelect>

        <Label className="font-normal">
          From
          <Input
            type="date"
            className="w-40"
            value={filters.from ?? ''}
            onChange={(e) => applyFilters({ from: e.target.value || undefined })}
          />
        </Label>
        <Label className="font-normal">
          To
          <Input
            type="date"
            className="w-40"
            value={filters.to ?? ''}
            min={filters.from}
            onChange={(e) => applyFilters({ to: e.target.value || undefined })}
          />
        </Label>

        {filtered && (
          <Link href={pathname} className="text-sm underline underline-offset-4">
            Clear filters
          </Link>
        )}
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
          {filtered ? 'No events match these filters.' : 'No requests yet.'}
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
              <EventTable events={data.data} hrefFor={(id) => `/manage/events/${id}`} staffView />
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
