// Pick fields explicitly so new DB columns never leak into the API by accident.
// Money leaves as a string with 2 places, e.g. "45000.00" (JSON numbers are floats).
import type { getEvent, listEvents, PricedItem } from './events.service.js'

type EventSummary = Awaited<ReturnType<typeof listEvents>>['events'][number]
type EventDetail = Awaited<ReturnType<typeof getEvent>>

export const toEventItemDto = (item: PricedItem) => ({
  productId: item.productId,
  productName: item.productName,
  quantity: item.quantity,
  unitPrice: item.unitPrice.toFixed(2),
  lineTotal: item.lineTotal.toFixed(2),
  productActive: item.productActive,
})

/** A row of the event list: totals only, no items. */
export const toEventSummaryDto = (event: EventSummary) => ({
  id: event.id,
  name: event.name,
  location: event.location,
  status: event.status,
  startAt: event.startAt,
  endAt: event.endAt,
  attendees: event.attendees,
  budget: event.budget.toFixed(2),
  totalCost: event.totalCost.toFixed(2),
  itemCount: event.items.length,
  customer: event.customer,
  // null = nobody has picked the request up yet.
  assignedStaff: event.assignedStaff,
  createdAt: event.createdAt,
  updatedAt: event.updatedAt,
})

export const toEventDetailDto = ({
  event,
  items,
  totalCost,
  prepDays,
  allowedActions,
}: EventDetail) => ({
  id: event.id,
  name: event.name,
  location: event.location,
  status: event.status,
  rejectReason: event.rejectReason,
  startAt: event.startAt,
  endAt: event.endAt,
  prepareStartAt: event.prepareStartAt,
  returnDueAt: event.returnDueAt,
  prepDays,
  attendees: event.attendees,
  budget: event.budget.toFixed(2),
  customer: event.customer,
  assignedStaff: event.assignedStaff,
  items: items.map(toEventItemDto),
  totalCost: totalCost.toFixed(2),
  statusHistories: event.statusHistories.map((history) => ({
    id: history.id,
    fromStatus: history.fromStatus,
    toStatus: history.toStatus,
    // null = the system (cron), or a user who was deleted.
    changedBy: history.changedBy,
    note: history.note,
    createdAt: history.createdAt,
  })),
  allowedActions,
  createdAt: event.createdAt,
  updatedAt: event.updatedAt,
})
