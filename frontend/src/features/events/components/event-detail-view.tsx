'use client'

import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatDateTime, formatMoney } from '@/lib/format'
import { useEvent } from '../queries'
import { EventAction, EventStatus, type EventDetail } from '../types'
import { EventActions } from './event-actions'
import { EventDetailSkeleton } from './event-detail-skeleton'
import { EventLoadError } from './event-load-error'
import { EventStatusBadge, statusLabel } from './event-status-badge'
import { AssignControl, StaffEventActions } from './staff-event-actions'

// A string, not a component prop: pages are Server Components and can't pass functions down.
type View = 'customer' | 'staff'

export function EventDetailView({ id, view }: { id: string; view: View }) {
  const { data: event, error, isPending } = useEvent(id)

  if (isPending) return <EventDetailSkeleton />
  if (error) {
    return (
      <EventLoadError
        error={error}
        backHref={view === 'staff' ? '/manage/events' : '/my-events'}
        backLabel={view === 'staff' ? 'Back to the event queue' : 'Back to my events'}
      />
    )
  }

  const staffView = view === 'staff'
  const notSubmittedYet =
    event.status === EventStatus.DRAFT || event.status === EventStatus.REJECTED
  const hasRemovedProducts = event.items.some((item) => !item.productActive)
  // In DRAFT/REJECTED, the backend drops SUBMIT from allowedActions only once preparation would
  // start in the past (TOO_LATE): say why the button is missing.
  const tooLate =
    notSubmittedYet &&
    event.allowedActions.includes(EventAction.EDIT) &&
    !event.allowedActions.includes(EventAction.SUBMIT)
  const overBudget = Number(event.totalCost) > Number(event.budget)

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold">{event.name}</h1>
            <EventStatusBadge status={event.status} />
          </div>
          <p className="text-sm text-muted-foreground">{event.location}</p>
        </div>
        {staffView ? <StaffEventActions event={event} /> : <EventActions event={event} />}
      </div>

      {staffView && (
        <dl className="grid gap-4 sm:grid-cols-2">
          <Stat label="Customer" value={event.customer.name} hint={event.customer.email} />
          <div className="flex flex-col gap-1 rounded-lg border p-4">
            <dt className="text-sm text-muted-foreground">Assigned to</dt>
            <dd className="font-semibold">{event.assignedStaff?.name ?? 'Unassigned'}</dd>
            {event.allowedActions.includes(EventAction.ASSIGN) && (
              <dd>
                <AssignControl event={event} />
              </dd>
            )}
          </div>
        </dl>
      )}

      {event.status === EventStatus.REJECTED && event.rejectReason && (
        <Notice tone="destructive" title={staffView ? 'Rejected' : 'Your request was rejected'}>
          {event.rejectReason}
          {staffView
            ? ' Waiting for the customer to edit and submit again.'
            : ' Edit the event and submit it again.'}
        </Notice>
      )}
      {!staffView && notSubmittedYet && hasRemovedProducts && (
        <Notice tone="destructive" title="Some equipment is no longer available">
          Edit the event and remove it before submitting.
        </Notice>
      )}
      {!staffView && tooLate && (
        <Notice title="Too late to submit with these dates">
          Preparation would already have started. Edit the dates to submit this request.
        </Notice>
      )}

      <dl className="grid gap-4 sm:grid-cols-3">
        <Stat label="Event starts" value={formatDateTime(event.startAt)} />
        <Stat label="Event ends" value={formatDateTime(event.endAt)} />
        <Stat label="Attendees" value={event.attendees.toLocaleString('en-US')} />
        <Stat
          label="Preparation starts"
          value={formatDateTime(event.prepareStartAt)}
          hint={`${event.prepDays} day(s) before the start; equipment is reserved from here`}
        />
        <Stat
          label="Return due"
          value={formatDateTime(event.returnDueAt)}
          hint="Equipment stays reserved until returned"
        />
        <Stat
          label="Total cost"
          value={formatMoney(event.totalCost)}
          hint={`Budget ${formatMoney(event.budget)}${overBudget ? ' · over budget' : ''}`}
        />
      </dl>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Equipment</h2>
        <EventItems event={event} />
        <p className="text-xs text-muted-foreground">
          {event.status === EventStatus.DRAFT
            ? "Prices follow the current catalogue until you submit, then they're fixed."
            : 'Prices were fixed when the request was last submitted or edited.'}
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">History</h2>
        <EventHistory event={event} />
      </section>
    </div>
  )
}

function Notice({
  tone,
  title,
  children,
}: {
  tone?: 'destructive'
  title: string
  children: React.ReactNode
}) {
  return (
    <div
      role={tone === 'destructive' ? 'alert' : 'status'}
      className={
        tone === 'destructive'
          ? 'rounded-lg border border-destructive/50 p-4 text-sm'
          : 'rounded-lg border p-4 text-sm'
      }
    >
      <p className={tone === 'destructive' ? 'font-medium text-destructive' : 'font-medium'}>
        {title}
      </p>
      <p className="text-muted-foreground">{children}</p>
    </div>
  )
}

function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
      {hint && <dd className="text-xs text-muted-foreground">{hint}</dd>}
    </div>
  )
}

function EventItems({ event }: { event: EventDetail }) {
  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Product</TableHead>
            <TableHead className="text-right">Unit price</TableHead>
            <TableHead className="text-right">Quantity</TableHead>
            <TableHead className="text-right">Line total</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {event.items.map((item) => (
            <TableRow key={item.productId}>
              <TableCell>
                <span className="font-medium">{item.productName}</span>
                {!item.productActive && (
                  <Badge variant="outline" className="ml-2">
                    No longer available
                  </Badge>
                )}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {formatMoney(item.unitPrice)}
              </TableCell>
              <TableCell className="text-right tabular-nums">{item.quantity}</TableCell>
              <TableCell className="text-right tabular-nums">
                {formatMoney(item.lineTotal)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell colSpan={3}>Total</TableCell>
            <TableCell className="text-right tabular-nums">
              {formatMoney(event.totalCost)}
            </TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  )
}

function EventHistory({ event }: { event: EventDetail }) {
  return (
    <ol className="flex flex-col gap-3 border-l pl-4">
      {event.statusHistories.map((history) => {
        // Schedule and assignee changes keep the status and say what changed in the note.
        const noteOnly = history.fromStatus === history.toStatus && Boolean(history.note)
        return (
          <li key={history.id} className="flex flex-col gap-0.5 text-sm">
            <span className="font-medium">
              {noteOnly
                ? history.note
                : history.fromStatus
                  ? `${statusLabel(history.fromStatus)} → ${statusLabel(history.toStatus)}`
                  : `Created as ${statusLabel(history.toStatus).toLowerCase()}`}
            </span>
            <span className="text-muted-foreground">
              {formatDateTime(history.createdAt)} · {history.changedBy?.name ?? 'System'}
            </span>
            {history.note && !noteOnly && (
              <span className="text-muted-foreground">“{history.note}”</span>
            )}
          </li>
        )
      })}
    </ol>
  )
}
