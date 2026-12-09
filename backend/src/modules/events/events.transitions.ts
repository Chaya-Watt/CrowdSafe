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
        const productIds = items.map((item) => item.productId).toSorted()

        // Sorted by id like every product lock, so two transactions can't deadlock.
        await tx.$queryRaw`
          SELECT id FROM products WHERE id = ANY(${productIds}::uuid[]) ORDER BY id FOR UPDATE`
        const products = await tx.product.findMany({
          where: { id: { in: productIds } },
          select: { id: true, name: true, unitPrice: true, isActive: true },
        })

        const deleted = products.filter((product) => !product.isActive)
        if (deleted.length > 0) {
          throw conflict(
            'Some products are no longer available: remove them first',
            'PRODUCT_UNAVAILABLE',
            {
              productIds: deleted.map((product) => product.id),
            },
          )
        }

        // The snapshot: the names and prices the customer saw when submitting.
        for (const product of products) {
          await tx.eventProductItem.updateMany({
            where: { eventId: id, productId: product.id },
            data: { productName: product.name, unitPrice: product.unitPrice },
          })
        }

        const window = { from: event.prepareStartAt, to: event.returnDueAt }
        const free = await freeUnits(tx, window, now, productIds)
        const names = new Map(products.map((product) => [product.id, product.name]))
        return items.flatMap(({ productId, quantity }): StockWarning[] => {
          const available = free.get(productId) ?? 0
          if (quantity <= available) return []
          return [
            { productId, productName: names.get(productId) ?? '', requested: quantity, available },
          ]
        })
      },
    },
    now,
  )
  return { detail: await getEvent(id, user, now), warnings: warnings ?? [] }
}

/** → CANCELLED. Stock held by an approved event is freed: CANCELLED doesn't reserve. */
export async function cancelEvent(id: string, user: AccessTokenPayload, now = new Date()) {
  await transitionStatus(id, EventAction.CANCEL, asActor(user), {}, now)
  return getEvent(id, user, now)
}
