// Stock checks shared by every write that changes what an event holds: submit (warns),
// approve and staff schedule changes (block).
import type { Event } from '../../generated/prisma/client.js'
import type { Db } from '../../lib/prisma.js'

export type StockWarning = {
  productId: string
  productName: string
  requested: number
  available: number
}

type RequestedItem = { productId: string; productName: string; quantity: number }

/**
 * Locks the product rows (SELECT ... FOR UPDATE), sorted by id like every product lock, so two
 * transactions can't deadlock. Call after the event row is locked: events first, then products.
 * Anyone changing stock or holding these products now waits for this transaction.
 */
export async function lockProducts(tx: Db, productIds: string[]) {
  const sorted = productIds.toSorted()
  await tx.$queryRaw`SELECT id FROM products WHERE id = ANY(${sorted}::uuid[]) ORDER BY id FOR UPDATE`
}

/** The items asking for more than is free (a product missing from `free` has none free). */
export const findShortages = (items: RequestedItem[], free: Map<string, number>): StockWarning[] =>
  items.flatMap(({ productId, productName, quantity }) => {
    const available = free.get(productId) ?? 0
    return quantity <= available ? [] : [{ productId, productName, requested: quantity, available }]
  })

export const reservationWindow = (event: Pick<Event, 'prepareStartAt' | 'returnDueAt'>) => ({
  from: event.prepareStartAt,
  to: event.returnDueAt,
})
