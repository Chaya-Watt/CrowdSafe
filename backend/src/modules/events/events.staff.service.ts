// Staff/admin changes that keep the status: the reservation window and who is responsible.
// Both lock the event row first (lockVisibleEvent), then products by id: the same order as
// transitionStatus, so they can't deadlock with it.
import { badRequest, conflict } from '../../errors/app-error.js'
import { EventStatus, UserRole } from '../../generated/prisma/client.js'
import type { AccessTokenPayload } from '../../lib/jwt.js'
import { prisma } from '../../lib/prisma.js'
import { freeUnits } from '../products/products.service.js'
import { RESERVING_STATUSES } from './domain/reservations.js'
import { adjustSchedule, type ScheduleAdjustment } from './domain/schedule.js'
import { EventAction } from './domain/status-machine.js'
import { asActor, assertAllowed, getEvent, lockVisibleEvent } from './events.service.js'
import { findShortages, lockProducts, reservationWindow } from './events.stock.service.js'

// Preparation days only mean something until preparation starts.
const PREP_ADJUSTABLE: readonly EventStatus[] = [
  EventStatus.SUBMITTED,
  EventStatus.UNDER_REVIEW,
  EventStatus.APPROVED,
]
const RESERVING = new Set<EventStatus>(RESERVING_STATUSES)

const bangkok = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Bangkok',
})

// Shaped like a Zod 400, so the frontend shows it under the field.
const fieldError = (field: string, message: string) =>
  badRequest(message, 'VALIDATION_ERROR', { formErrors: [], fieldErrors: { [field]: [message] } })

/**
 * Moves the reservation window (preparation days and/or return due date). If the event already
 * holds stock, the new window is re-checked under the product locks, like an approval.
 * @throws 400 (field errors) for a window in the past or a return before the end;
 *   409 INVALID_STATUS for prepDays once preparing; 409 INSUFFICIENT_STOCK.
 */
export async function updateSchedule(
  id: string,
  change: ScheduleAdjustment,
  user: AccessTokenPayload,
  now = new Date(),
) {
  await prisma.$transaction(async (tx) => {
    const event = await lockVisibleEvent(tx, id, user)
    assertAllowed(EventAction.EDIT_SCHEDULE, event, asActor(user), now)

    if (change.prepDays !== undefined && !PREP_ADJUSTABLE.includes(event.status)) {
      throw conflict(
        'Preparation has already started: only the return date can change',
        'INVALID_STATUS',
        { status: event.status },
      )
    }
    const next = adjustSchedule(event, change)
    if (change.prepDays !== undefined && next.prepareStartAt < now) {
      throw fieldError('prepDays', 'Preparation would start in the past')
    }
    if (change.returnDueAt !== undefined) {
      if (next.returnDueAt < event.endAt) {
        throw fieldError('returnDueAt', 'Must be on or after the event end')
      }
      if (next.returnDueAt <= now) throw fieldError('returnDueAt', 'Must be in the future')
    }

    const notes = [
      next.prepareStartAt.getTime() !== event.prepareStartAt.getTime() &&
        `preparation from ${bangkok.format(next.prepareStartAt)}`,
      next.returnDueAt.getTime() !== event.returnDueAt.getTime() &&
        `return due ${bangkok.format(next.returnDueAt)}`,
    ].filter((note) => note !== false)
    if (notes.length === 0) return

    await tx.event.update({
      where: { id },
      data: { prepareStartAt: next.prepareStartAt, returnDueAt: next.returnDueAt },
    })

    // Only events holding stock can over-book; a request under review is checked at approval.
    if (RESERVING.has(event.status)) {
      const items = await tx.eventProductItem.findMany({
        where: { eventId: id },
        select: { productId: true, productName: true, quantity: true },
      })
      const productIds = items.map((item) => item.productId)
      await lockProducts(tx, productIds)
      const free = await freeUnits(tx, reservationWindow(next), now, {
        productIds,
        excludeEventId: id,
      })
      const shortages = findShortages(items, free)
      if (shortages.length > 0) {
        throw conflict('Not enough stock for the new dates', 'INSUFFICIENT_STOCK', {
          items: shortages,
        })
      }
    }

    // Not a status change, but part of the event's audit trail.
    await tx.eventStatusHistory.create({
      data: {
        eventId: id,
        fromStatus: event.status,
        toStatus: event.status,
        changedById: user.userId,
        note: `Schedule changed: ${notes.join(', ')}`,
      },
    })
  })
  return getEvent(id, user, now)
}

/**
 * Admin: hands the event to another staff member (or admin). Changing the assignee makes any
 * in-flight action by the previous one fail (transitionStatus checks the assignee too).
 * @throws 400 if `staffId` isn't a staff member or an admin.
 */
export async function assignStaff(
  id: string,
  staffId: string,
  user: AccessTokenPayload,
  now = new Date(),
) {
  await prisma.$transaction(async (tx) => {
    const event = await lockVisibleEvent(tx, id, user)
    assertAllowed(EventAction.ASSIGN, event, asActor(user), now)

    const staff = await tx.user.findFirst({
      where: { id: staffId, role: { in: [UserRole.STAFF, UserRole.ADMIN] } },
      select: { name: true },
    })
    if (!staff) throw fieldError('staffId', 'Choose a staff member or an admin')
    if (event.assignedStaffId === staffId) return

    await tx.event.update({ where: { id }, data: { assignedStaffId: staffId } })
    await tx.eventStatusHistory.create({
      data: {
        eventId: id,
        fromStatus: event.status,
        toStatus: event.status,
        changedById: user.userId,
        note: `Assigned to ${staff.name}`,
      },
    })
  })
  return getEvent(id, user, now)
}
