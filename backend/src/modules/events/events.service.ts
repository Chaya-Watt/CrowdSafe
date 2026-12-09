import { notFound } from '../../errors/app-error.js'
import { EventStatus, Prisma, UserRole } from '../../generated/prisma/client.js'
import type { AccessTokenPayload } from '../../lib/jwt.js'
import { toSkipTake } from '../../lib/pagination.js'
import { prisma } from '../../lib/prisma.js'
import type { Db } from '../../lib/prisma.js'
import { prepDaysOf } from './domain/schedule.js'
import { allowedActions } from './domain/status-machine.js'
import type { ListEventsQuery } from './events.schemas.js'

/**
 * The events a user may see. Outside it an event answers 404, not 403, so nobody can probe
 * whether an id belongs to someone else's event (IDOR).
 */
function visibleTo(user: AccessTokenPayload): Prisma.EventWhereInput {
  if (user.role === UserRole.CUSTOMER) return { customerId: user.userId }
  // A draft is the customer's unfinished work, not yet a request for staff.
  return { status: { not: EventStatus.DRAFT } }
}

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
  const where: Prisma.EventWhereInput = {
    AND: [visibleTo(user), query.status ? { status: { in: query.status } } : {}],
  }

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
    allowedActions: allowedActions(event, { type: 'USER', ...user }, now),
  }
}
