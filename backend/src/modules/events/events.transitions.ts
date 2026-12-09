// Status changes. Every action (here and in the cron job) goes through transitionStatus, so the
// state machine, the concurrency guard and the history row can't be skipped.
import { conflict, notFound } from '../../errors/app-error.js'
import type { Event, Prisma } from '../../generated/prisma/client.js'
import type { AccessTokenPayload } from '../../lib/jwt.js'
import { prisma } from '../../lib/prisma.js'
import type { Db } from '../../lib/prisma.js'
import { freeUnits } from '../products/products.service.js'
import { EventAction } from './domain/status-machine.js'
import type { Actor } from './domain/status-machine.js'
import { asActor, assertAllowed, getEvent, visibleTo } from './events.service.js'

type TransitionOptions<T> = {
  /** Extra columns to set with the status, e.g. rejectReason. */
  data?: Prisma.EventUpdateManyMutationInput
  /** Saved on the history row. */
  note?: string
  /** Action-specific work after the status moved; throwing rolls everything back. */
  hook?: (tx: Db, event: Event) => Promise<T>
}

/**
 * Moves an event to the status `action` leads to, in one transaction:
 * 1. checks the state machine on the event as read;
 * 2. updates only if status and assignee are still what was checked (0 rows → 409 STATUS_CHANGED);
 * 3. runs `hook`; 4. records the history row (changedById null = SYSTEM).
 * Lock order: the UPDATE locks the event row before any hook locks product rows. Every
 * transaction takes them in that order (event, then products by id), so none can deadlock.
 * @returns what `hook` returned.
 * @throws 404 if not visible; 403/409 from the state machine; 409 STATUS_CHANGED.
 */
export async function transitionStatus<T = undefined>(
  id: string,
  action: EventAction,
  actor: Actor,
  { data, note, hook }: TransitionOptions<T> = {},
  now = new Date(),
): Promise<T | undefined> {
  return prisma.$transaction(async (tx) => {
    const event = await tx.event.findFirst({
      where: { AND: [{ id }, actor.type === 'SYSTEM' ? {} : visibleTo(actor)] },
    })
    if (!event) throw notFound('Event not found')

    const to = assertAllowed(action, event, actor, now)
    if (!to) throw new Error(`${action} does not change the status`)

    // Optimistic guard instead of a lock held while checking: a staff click and the cron job
    // racing on the same event can't both win.
    const { count } = await tx.event.updateMany({
      where: { id, status: event.status, assignedStaffId: event.assignedStaffId },
      data: { ...data, status: to },
    })
    if (count === 0) {
      throw conflict(
        'This event was just changed by someone else. Reload it and try again.',
        'STATUS_CHANGED',
      )
    }

    const result = await hook?.(tx, event)
    await tx.eventStatusHistory.create({
      data: {
        eventId: id,
        fromStatus: event.status,
        toStatus: to,
        changedById: actor.type === 'USER' ? actor.userId : null,
        note,
      },
    })
    return result
  })
}

export type StockWarning = {
  productId: string
  productName: string
  requested: number
  available: number
}

type RequestedItem = { productId: string; productName: string; quantity: number }

/**
 * Locks the product rows (SELECT ... FOR UPDATE), sorted by id like every product lock, so two
 * transactions can't deadlock. Call after the event row is locked (transitionStatus's UPDATE).
 * Anyone changing stock or deleting one of these products now waits for this transaction.
 */
async function lockProducts(tx: Db, productIds: string[]) {
  const sorted = productIds.toSorted()
  await tx.$queryRaw`SELECT id FROM products WHERE id = ANY(${sorted}::uuid[]) ORDER BY id FOR UPDATE`
}

/** The items asking for more than is free (a product missing from `free` has none free). */
const findShortages = (items: RequestedItem[], free: Map<string, number>): StockWarning[] =>
  items.flatMap(({ productId, productName, quantity }) => {
    const available = free.get(productId) ?? 0
    return quantity <= available ? [] : [{ productId, productName, requested: quantity, available }]
  })

const reservationWindow = (event: Event) => ({ from: event.prepareStartAt, to: event.returnDueAt })

/**
 * DRAFT or REJECTED → SUBMITTED. Re-checks the products under a lock (an admin may be deleting
 * one right now), snapshots today's prices, and warns about short stock without blocking:
 * staff decide, and approving re-checks under a lock.
 * @throws 409 PRODUCT_UNAVAILABLE (details.productIds) if a product was deleted; see transitionStatus.
 */
export async function submitEvent(id: string, user: AccessTokenPayload, now = new Date()) {
  const warnings = await transitionStatus(
    id,
    EventAction.SUBMIT,
    asActor(user),
    {
      // A fresh submission. The old reason stays in the rejection's history note.
      data: { rejectReason: null },
      hook: async (tx, event) => {
        const items = await tx.eventProductItem.findMany({
          where: { eventId: id },
          select: { productId: true, quantity: true },
        })
        const productIds = items.map((item) => item.productId)

        await lockProducts(tx, productIds)
        const products = await tx.product.findMany({
          where: { id: { in: productIds } },
          select: { id: true, name: true, unitPrice: true, isActive: true },
        })

        const deleted = products.filter((product) => !product.isActive)
        if (deleted.length > 0) {
          throw conflict(
            'Some products are no longer available: remove them first',
            'PRODUCT_UNAVAILABLE',
            { productIds: deleted.map((product) => product.id) },
          )
        }

        // The snapshot: the names and prices the customer saw when submitting.
        for (const product of products) {
          await tx.eventProductItem.updateMany({
            where: { eventId: id, productId: product.id },
            data: { productName: product.name, unitPrice: product.unitPrice },
          })
        }

        const names = new Map(products.map((product) => [product.id, product.name]))
        const free = await freeUnits(tx, reservationWindow(event), now, { productIds })
        return findShortages(
          items.map((item) => ({ ...item, productName: names.get(item.productId) ?? '' })),
          free,
        )
      },
    },
    now,
  )
  return { detail: await getEvent(id, user, now), warnings: warnings ?? [] }
}

/**
 * UNDER_REVIEW → APPROVED: the one real stock check. With the products locked, every item must
 * fit in what other reserving events leave free at their peak over this event's window.
 * The status is already APPROVED inside the transaction when this runs, so the event itself is
 * excluded, or it would count against itself.
 * @throws 409 INSUFFICIENT_STOCK (details.items: StockWarning[]), rolling the approval back.
 */
export const approveEvent = (id: string, user: AccessTokenPayload, now = new Date()) =>
  act(
    id,
    EventAction.APPROVE,
    user,
    {
      hook: async (tx, event) => {
        const items = await tx.eventProductItem.findMany({
          where: { eventId: id },
          select: { productId: true, productName: true, quantity: true },
        })
        const productIds = items.map((item) => item.productId)

        await lockProducts(tx, productIds)
        const free = await freeUnits(tx, reservationWindow(event), now, {
          productIds,
          excludeEventId: id,
        })
        const shortages = findShortages(items, free)
        if (shortages.length > 0) {
          throw conflict('Not enough stock for these dates', 'INSUFFICIENT_STOCK', {
            items: shortages,
          })
        }
      },
    },
    now,
  )

/** Runs `action` for a signed-in user and returns the event as they now see it. */
async function act(
  id: string,
  action: EventAction,
  user: AccessTokenPayload,
  options: TransitionOptions<unknown> = {},
  now = new Date(),
) {
  await transitionStatus(id, action, asActor(user), options, now)
  return getEvent(id, user, now)
}

/** → CANCELLED. Stock held by an approved event is freed: CANCELLED doesn't reserve. */
export const cancelEvent = (id: string, user: AccessTokenPayload, now = new Date()) =>
  act(id, EventAction.CANCEL, user, {}, now)

/**
 * SUBMITTED → UNDER_REVIEW. Whoever starts the review becomes responsible for the event,
 * unless an admin already assigned someone.
 */
export const startReview = (id: string, user: AccessTokenPayload, now = new Date()) =>
  act(
    id,
    EventAction.START_REVIEW,
    user,
    {
      hook: async (tx, event) => {
        if (event.assignedStaffId) return
        await tx.event.update({ where: { id }, data: { assignedStaffId: user.userId } })
      },
    },
    now,
  )

/** UNDER_REVIEW → REJECTED. The reason is shown to the customer and kept in the history. */
export const rejectEvent = (
  id: string,
  reason: string,
  user: AccessTokenPayload,
  now = new Date(),
) => act(id, EventAction.REJECT, user, { data: { rejectReason: reason }, note: reason }, now)

/** AWAITING_RETURN or OVERDUE → RETURNED: the stock is free again. */
export const returnEvent = (
  id: string,
  note: string | undefined,
  user: AccessTokenPayload,
  now = new Date(),
) => act(id, EventAction.RETURN, user, { note }, now)

/** Actions with no input or side work: the state machine decides everything. */
export type PlainAction =
  | typeof EventAction.PREPARE
  | typeof EventAction.DEPLOY
  | typeof EventAction.AWAIT_RETURN
  | typeof EventAction.MARK_OVERDUE

export const runPlainAction = (
  id: string,
  action: PlainAction,
  user: AccessTokenPayload,
  now = new Date(),
) => act(id, action, user, {}, now)
