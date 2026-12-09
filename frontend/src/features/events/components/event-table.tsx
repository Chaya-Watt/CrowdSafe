import Link from 'next/link'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatDateTime, formatMoney } from '@/lib/format'
import type { EventSummary } from '../types'
import { EventStatusBadge } from './event-status-badge'

/**
 * Event rows for both lists. `staffView` adds who asked (customer) and who handles it: the
 * customer's own list doesn't need them.
 */
export function EventTable({
  events,
  hrefFor,
  staffView = false,
}: {
  events: EventSummary[]
  hrefFor: (id: string) => string
  staffView?: boolean
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Event</TableHead>
          {staffView && <TableHead>Customer</TableHead>}
          <TableHead>Status</TableHead>
          <TableHead>Starts</TableHead>
          {staffView && <TableHead>Assigned to</TableHead>}
          <TableHead className="text-right">Items</TableHead>
          <TableHead className="text-right">Total cost</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {events.map((event) => (
          <TableRow key={event.id}>
            <TableCell>
              <Link href={hrefFor(event.id)} className="font-medium hover:underline">
                {event.name}
              </Link>
              <div className="text-xs text-muted-foreground">{event.location}</div>
            </TableCell>
            {staffView && <TableCell>{event.customer.name}</TableCell>}
            <TableCell>
              <EventStatusBadge status={event.status} />
            </TableCell>
            <TableCell>{formatDateTime(event.startAt)}</TableCell>
            {staffView && (
              <TableCell>
                {event.assignedStaff?.name ?? (
                  <span className="text-muted-foreground">Unassigned</span>
                )}
              </TableCell>
            )}
            <TableCell className="text-right tabular-nums">{event.itemCount}</TableCell>
            <TableCell className="text-right tabular-nums">
              {formatMoney(event.totalCost)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
