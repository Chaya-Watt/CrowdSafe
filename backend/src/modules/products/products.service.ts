import { forbidden, notFound } from '../../errors/app-error.js'
import { EventStatus, UserRole } from '../../generated/prisma/client.js'
import type { Prisma } from '../../generated/prisma/client.js'
import { toSkipTake } from '../../lib/pagination.js'
import { prisma } from '../../lib/prisma.js'
import type { Db } from '../../lib/prisma.js'
import { peakReserved } from '../events/domain/reservations.js'
import type { ListProductsQuery } from './products.schemas.js'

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
