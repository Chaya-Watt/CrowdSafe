import { conflict, forbidden, notFound } from '../../errors/app-error.js'
import { EventStatus, Prisma, UserRole } from '../../generated/prisma/client.js'
import type { AccessTokenPayload } from '../../lib/jwt.js'
import { toSkipTake } from '../../lib/pagination.js'
import { prisma } from '../../lib/prisma.js'
import type { Db } from '../../lib/prisma.js'
import { planSchedule, prepDaysOf, reschedule } from './domain/schedule.js'
import { allowedActions, checkAction, EventAction } from './domain/status-machine.js'
import type { Actor } from './domain/status-machine.js'
import type { EventInput, ListEventsQuery } from './events.schemas.js'

/**
 * The events a user may see. Outside it an event answers 404, not 403, so nobody can probe
 * whether an id belongs to someone else's event (IDOR).
 */
export function visibleTo(user: AccessTokenPayload): Prisma.EventWhereInput {
  if (user.role === UserRole.CUSTOMER) return { customerId: user.userId }
  // A draft is the customer's unfinished work, not yet a request for staff.
  return { status: { not: EventStatus.DRAFT } }
}

/** The signed-in user as the state machine's actor. */
export const asActor = (user: AccessTokenPayload): Actor => ({ type: 'USER', ...user })

const itemSelect = {
  productId: true,
  quantity: true,
  productName: true,
  unitPrice: true,
  product: { select: { name: true, unitPrice: true, isActive: true } },
} satisfies Prisma.EventProductItemSelect

type ItemRow = Prisma.EventProductItemGetPayload<{ select: typeof itemSelect }>

/**
 * A DRAFT shows today's product names and prices; from submit on, the snapshot the customer
 * agreed to, so an admin changing a price later doesn't touch it.
 */
export function priceItems(status: EventStatus, rows: ItemRow[]) {
  const live = status === EventStatus.DRAFT
  const items = rows.map((row) => {
    const unitPrice = live ? row.product.unitPrice : row.unitPrice
    return {
      productId: row.productId,
      productName: live ? row.product.name : row.productName,
      quantity: row.quantity,
      unitPrice,
      lineTotal: unitPrice.mul(row.quantity),
      // false: deleted after it was added. A draft must drop it before submitting.
      productActive: row.product.isActive,
    }
  })
  const totalCost = items.reduce((sum, item) => sum.add(item.lineTotal), new Prisma.Decimal(0))
  return { items, totalCost }
}

export type PricedItem = ReturnType<typeof priceItems>['items'][number]

export const listEvents = async (
  query: ListEventsQuery,
  user: AccessTokenPayload,
  db: Db = prisma,
) => {
  const where: Prisma.EventWhereInput = { AND: listFilters(query, user) }

  const [rows, total] = await Promise.all([
    db.event.findMany({
      where,
      select: {
        id: true,
        name: true,
        location: true,
        status: true,
        startAt: true,
        endAt: true,
        attendees: true,
        budget: true,
        createdAt: true,
        updatedAt: true,
        customer: { select: { id: true, name: true } },
        assignedStaff: { select: { id: true, name: true } },
        items: { select: itemSelect },
      },
      // Latest events first; id breaks ties so rows can't swap between pages.
      orderBy: [{ startAt: 'desc' }, { id: 'desc' }],
      ...toSkipTake(query),
    }),
    db.event.count({ where }),
  ])

  const events = rows.map(({ items, ...event }) => ({
    ...event,
    ...priceItems(event.status, items),
  }))
  return { events, total }
}

/**
 * One event with its priced items, status history and the actions `user` may take now.
 * @throws 404 if it doesn't exist or `user` may not see it.
 */
function listFilters(query: ListEventsQuery, user: AccessTokenPayload) {
  const isStaff = user.role !== UserRole.CUSTOMER
  const filters: Prisma.EventWhereInput[] = [visibleTo(user)]
  if (query.status) filters.push({ status: { in: query.status } })
  if (isStaff && query.assignee) {
    filters.push({
      assignedStaffId:
        query.assignee === 'me'
          ? user.userId
          : query.assignee === 'unassigned'
            ? null
            : query.assignee,
    })
  }
  // Overlap, half-open like reservations: ends after `from` and starts before `to`.
  if (query.from) filters.push({ endAt: { gt: query.from } })
  if (query.to) filters.push({ startAt: { lt: query.to } })
  if (query.q) {
    // ILIKE '%q%' scans the rows; fine at this size (pg_trgm index is the upgrade).
    const contains = { contains: query.q, mode: 'insensitive' } as const
    filters.push({
      OR: [
        { name: contains },
        { location: contains },
        ...(isStaff ? [{ customer: { name: contains } }] : []),
      ],
    })
  }
  return filters
}

export const getEvent = async (
  id: string,
  user: AccessTokenPayload,
  now = new Date(),
  db: Db = prisma,
) => {
  const event = await db.event.findFirst({
    where: { AND: [{ id }, visibleTo(user)] },
    include: {
      customer: { select: { id: true, name: true, email: true } },
      assignedStaff: { select: { id: true, name: true } },
      items: { select: itemSelect, orderBy: { id: 'asc' } },
      statusHistories: {
        include: { changedBy: { select: { id: true, name: true } } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      },
    },
  })
  if (!event) throw notFound('Event not found')

  const { items, ...rest } = event
  return {
    event: rest,
    ...priceItems(event.status, items),
    prepDays: prepDaysOf(event),
    allowedActions: allowedActions(event, asActor(user), now),
  }
}

/** Creates a DRAFT owned by `user`, with its first history row. Returns it like getEvent. */
export const createEvent = async (
  input: EventInput,
  user: AccessTokenPayload,
  now = new Date(),
) => {
  const { id } = await prisma.$transaction(async (tx) => {
    const items = await snapshotItems(tx, input.items)
    return tx.event.create({
      data: {
        ...eventFields(input),
        ...planSchedule(input),
        customerId: user.userId,
        items: { create: items },
        statusHistories: { create: { toStatus: EventStatus.DRAFT, changedById: user.userId } },
      },
      select: { id: true },
    })
  })
  return getEvent(id, user, now)
}

/**
 * Replaces the event's details and items (owner, in DRAFT, SUBMITTED or REJECTED).
 * Items get a fresh price snapshot: the customer saw today's prices when saving the form.
 * @throws 404 if not visible; 403/409 from the state machine; 409 PRODUCT_UNAVAILABLE.
 */
export const updateEvent = async (
  id: string,
  input: EventInput,
  user: AccessTokenPayload,
  now = new Date(),
) => {
  await prisma.$transaction(async (tx) => {
    const event = await lockVisibleEvent(tx, id, user)
    assertAllowed(EventAction.EDIT, event, asActor(user), now)
    const items = await snapshotItems(tx, input.items)

    await tx.eventProductItem.deleteMany({ where: { eventId: id } })
    await tx.event.update({
      where: { id },
      data: {
        ...eventFields(input),
        ...reschedule(event, input),
        items: { create: items },
      },
    })
  })
  return getEvent(id, user, now)
}

/**
 * Deletes a DRAFT for good (items and history cascade). Other statuses are cancelled instead.
 * @throws 404 if not visible; 403/409 from the state machine.
 */
export const deleteEvent = async (id: string, user: AccessTokenPayload, now = new Date()) => {
  await prisma.$transaction(async (tx) => {
    const event = await lockVisibleEvent(tx, id, user)
    assertAllowed(EventAction.DELETE, event, asActor(user), now)
    await tx.event.delete({ where: { id } })
  })
}

/** The fields copied from the form as-is (dates go through the schedule functions). */
const eventFields = ({ name, location, attendees, budget }: EventInput) => ({
  name,
  location,
  attendees,
  budget,
})

/**
 * Locks the event row until the transaction ends, then reads it fresh. A staff member starting
 * the review (SUBMITTED → UNDER_REVIEW) waits for this edit, so a customer can't change an event
 * that is already being reviewed.
 * @throws 404 if it doesn't exist or `user` may not see it.
 */
/**
 * Locks the event row (SELECT ... FOR UPDATE) for a multi-step change and returns it as read
 * under the lock. @throws 404 if `user` can't see it (checked before locking).
 */
export async function lockVisibleEvent(tx: Db, id: string, user: AccessTokenPayload) {
  // Visibility first, without a lock: the owner never changes, and strangers mustn't hold locks.
  const visible = await tx.event.findFirst({
    where: { AND: [{ id }, visibleTo(user)] },
    select: { id: true },
  })
  if (!visible) throw notFound('Event not found')

  await tx.$queryRaw`SELECT id FROM events WHERE id = ${id}::uuid FOR UPDATE`
  // Read again after the lock: the status may have changed while we waited.
  const event = await tx.event.findUnique({ where: { id } })
  if (!event) throw notFound('Event not found')
  return event
}

/**
 * Throws the HTTP error for a refused action, or returns the status it leads to (null = unchanged).
 * FORBIDDEN → 403; WRONG_STATUS → 409 INVALID_STATUS; TOO_EARLY / TOO_LATE → 409 of that code.
 */
// Error messages reach the UI as-is. A Record: a new action fails typecheck until it has one.
const ACTION_PHRASES: Record<EventAction, string> = {
  EDIT: 'edit this event',
  DELETE: 'delete this event',
  SUBMIT: 'submit this event',
  CANCEL: 'cancel this event',
  START_REVIEW: 'start reviewing this event',
  APPROVE: 'approve this event',
  REJECT: 'reject this event',
  PREPARE: 'start preparing this event',
  DEPLOY: 'mark this event deployed',
  AWAIT_RETURN: 'mark this event as awaiting return',
  MARK_OVERDUE: 'mark this event overdue',
  RETURN: 'mark this event returned',
  EDIT_SCHEDULE: 'change the schedule of this event',
  ASSIGN: 'reassign this event',
}

export function assertAllowed(
  action: EventAction,
  event: Parameters<typeof checkAction>[1],
  actor: Actor,
  now: Date,
): EventStatus | null {
  const check = checkAction(action, event, actor, now)
  if (check.ok) return check.to

  const what = ACTION_PHRASES[action]
  switch (check.reason) {
    case 'FORBIDDEN':
      throw forbidden(`You can't ${what}`)
    case 'WRONG_STATUS':
      throw conflict(
        `Can't ${what} while it is ${event.status.toLowerCase().replaceAll('_', ' ')}`,
        'INVALID_STATUS',
        { status: event.status },
      )
    case 'TOO_EARLY':
      throw conflict(`Too early to ${what}`, 'TOO_EARLY')
    case 'TOO_LATE':
      throw conflict(`Too late to ${what}: change its dates first`, 'TOO_LATE')
  }
}

/**
 * The items with today's product name and price copied in.
 * @throws 409 PRODUCT_UNAVAILABLE (details.productIds) if a product is missing or deleted.
 */
async function snapshotItems(db: Db, items: EventInput['items']) {
  const products = await db.product.findMany({
    where: { id: { in: items.map((item) => item.productId) }, isActive: true },
    select: { id: true, name: true, unitPrice: true },
  })
  const byId = new Map(products.map((product) => [product.id, product]))

  const unavailable = items.filter((item) => !byId.has(item.productId))
  if (unavailable.length > 0) {
    throw conflict('Some products are no longer available', 'PRODUCT_UNAVAILABLE', {
      productIds: unavailable.map((item) => item.productId),
    })
  }

  return items.flatMap(({ productId, quantity }) => {
    const product = byId.get(productId)
    return product
      ? [{ productId, quantity, productName: product.name, unitPrice: product.unitPrice }]
      : []
  })
}
