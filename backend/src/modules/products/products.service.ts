import { conflict, forbidden, notFound } from '../../errors/app-error.js'
import { EventStatus, UserRole } from '../../generated/prisma/client.js'
import type { Prisma } from '../../generated/prisma/client.js'
import { toSkipTake } from '../../lib/pagination.js'
import { prisma } from '../../lib/prisma.js'
import type { Db } from '../../lib/prisma.js'
import { peakReserved, RESERVING_STATUSES } from '../events/domain/reservations.js'
import { planSchedule } from '../events/domain/schedule.js'
import type {
  AvailabilityQuery,
  CreateProductInput,
  ListProductsQuery,
  UpdateProductInput,
} from './products.schemas.js'

/** Events in these statuses use the product: listed on its page, and they block deleting it. */
export const IN_USE_STATUSES = [
  EventStatus.SUBMITTED,
  EventStatus.UNDER_REVIEW,
  EventStatus.APPROVED,
  EventStatus.PREPARING,
  EventStatus.DEPLOYED,
  EventStatus.AWAITING_RETURN,
  EventStatus.OVERDUE,
]

export const listProducts = async (query: ListProductsQuery, role: UserRole, db: Db = prisma) => {
  if (query.includeInactive && role !== UserRole.ADMIN) {
    throw forbidden('Only admins can list inactive products')
  }

  const where: Prisma.ProductWhereInput = {
    ...(!query.includeInactive && { isActive: true }),
    ...(query.q && { name: { contains: query.q, mode: 'insensitive' } }),
  }

  const [items, total] = await Promise.all([
    db.product.findMany({
      where,
      // id breaks ties so rows with the same name can't swap between pages.
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      ...toSkipTake(query),
    }),
    db.product.count({ where }),
  ])
  return { items, total }
}

/**
 * A product with the events using it, and `reservedPeak`: the most units held at once from now on,
 * i.e. the lowest totalStock the admin may set.
 * @throws 404 if the product doesn't exist (inactive ones are returned, so they can be restored).
 */
export const getProduct = async (id: string, now = new Date(), db: Db = prisma) => {
  const product = await db.product.findUnique({
    where: { id },
    include: {
      eventItems: {
        where: { event: { status: { in: IN_USE_STATUSES } } },
        select: {
          quantity: true,
          event: {
            select: {
              id: true,
              name: true,
              status: true,
              prepareStartAt: true,
              startAt: true,
              endAt: true,
              returnDueAt: true,
            },
          },
        },
        orderBy: { event: { prepareStartAt: 'asc' } },
      },
    },
  })
  if (!product) throw notFound('Product not found')

  const { eventItems, ...rest } = product
  // Pass every in-use item: peakReserved itself skips the ones not holding stock (e.g. SUBMITTED).
  const reservedPeak = peakReserved(
    eventItems.map(({ quantity, event }) => ({ quantity, ...event })),
    { from: now, to: null },
    now,
  )
  return { product: rest, events: eventItems, reservedPeak }
}

/**
 * Units of each active product still free for an event with this schedule: totalStock minus the
 * peak already reserved in its reservation window. A form preview only: approving re-checks under
 * a row lock. Sorted like the product list (name, id).
 */
export const getAvailability = async (
  input: AvailabilityQuery,
  now = new Date(),
  db: Db = prisma,
) => {
  // The backend owns the window rules (prep days before, return grace after); the form doesn't.
  const { prepareStartAt: from, returnDueAt: to } = planSchedule(input)
  const free = await freeUnits(db, { from, to }, now)
  const availability = [...free].map(([productId, available]) => ({ productId, available }))
  return { availability, window: { from, to } }
}

type FreeUnitsOptions = {
  /** Check only these products. */
  productIds?: string[]
  /** Leave this event out: approving counts what *other* events hold. */
  excludeEventId?: string
}

/**
 * Free units per active product in `window` (productId → units), in product list order.
 * Events that don't hold stock (e.g. SUBMITTED) don't count.
 */
export async function freeUnits(
  db: Db,
  window: { from: Date; to: Date },
  now: Date,
  { productIds, excludeEventId }: FreeUnitsOptions = {},
): Promise<Map<string, number>> {
  const productFilter = productIds && { id: { in: productIds } }
  const [products, items] = await Promise.all([
    db.product.findMany({
      where: { isActive: true, ...productFilter },
      select: { id: true, totalStock: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    }),
    db.eventProductItem.findMany({
      where: {
        product: { isActive: true, ...productFilter },
        // Only a start bound: an unreturned item stays held past its returnDueAt, so the end
        // can't be filtered in SQL. peakReserved applies that rule.
        event: {
          status: { in: [...RESERVING_STATUSES] },
          prepareStartAt: { lt: window.to },
          ...(excludeEventId && { id: { not: excludeEventId } }),
        },
      },
      select: {
        productId: true,
        quantity: true,
        event: { select: { status: true, prepareStartAt: true, returnDueAt: true } },
      },
    }),
  ])

  const itemsByProduct = Map.groupBy(items, (item) => item.productId)
  return new Map(
    products.map(({ id, totalStock }) => {
      const held = (itemsByProduct.get(id) ?? []).map(({ quantity, event }) => ({
        quantity,
        ...event,
      }))
      const peak = peakReserved(held, window, now)
      // Can exceed stock: a late return overlaps events approved for after it was due.
      return [id, Math.max(0, totalStock - peak)]
    }),
  )
}

export const createProduct = (input: CreateProductInput, db: Db = prisma) =>
  db.product.create({ data: input })

/**
 * Updates the given fields. A new totalStock is checked against the reservations under a row lock.
 * @throws 404 if missing; 409 STOCK_BELOW_RESERVED (details.reservedPeak) if stock would go too low.
 */
export const updateProduct = async (id: string, input: UpdateProductInput, now = new Date()) => {
  const { totalStock } = input
  // Name, price, image and restore don't affect reservations: no lock needed (P2025 → 404).
  if (totalStock === undefined) return prisma.product.update({ where: { id }, data: input })

  return prisma.$transaction(async (tx) => {
    await lockProduct(tx, id)
    const reservedPeak = await reservedPeakFrom(tx, id, now)
    if (totalStock < reservedPeak) {
      throw conflict(
        `Stock can't go below ${reservedPeak}: that many units are reserved at the same time`,
        'STOCK_BELOW_RESERVED',
        { reservedPeak },
      )
    }
    return tx.product.update({ where: { id }, data: input })
  })
}

/**
 * Soft delete: hidden from new events, history kept. Idempotent.
 * @throws 404 if missing; 409 PRODUCT_IN_USE (details.eventCount) if an active event uses it.
 */
export const deactivateProduct = async (id: string) => {
  await prisma.$transaction(async (tx) => {
    await lockProduct(tx, id)
    const eventCount = await tx.eventProductItem.count({
      where: { productId: id, event: { status: { in: IN_USE_STATUSES } } },
    })
    if (eventCount > 0) {
      throw conflict(`Product is used by ${eventCount} active event(s)`, 'PRODUCT_IN_USE', {
        eventCount,
      })
    }
    await tx.product.update({ where: { id }, data: { isActive: false } })
  })
}

/**
 * Locks the product row until the transaction ends. Approvals lock the same rows (Step 5), so a stock
 * change and an approval can't both pass their check on stale numbers: the second waits for the first.
 */
async function lockProduct(tx: Db, id: string): Promise<void> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM products WHERE id = ${id}::uuid FOR UPDATE`
  if (rows.length === 0) throw notFound('Product not found')
}

/** Most units of the product held at once from `now` on: the lowest totalStock allowed. */
async function reservedPeakFrom(db: Db, productId: string, now: Date): Promise<number> {
  const items = await db.eventProductItem.findMany({
    where: { productId, event: { status: { in: [...RESERVING_STATUSES] } } },
    select: {
      quantity: true,
      event: { select: { status: true, prepareStartAt: true, returnDueAt: true } },
    },
  })
  return peakReserved(
    items.map(({ quantity, event }) => ({ quantity, ...event })),
    { from: now, to: null },
    now,
  )
}
