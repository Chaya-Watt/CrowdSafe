// Demo data: wipes every table, then inserts users, products and events in several statuses.
// Run with `npm run db:seed`. Dates are relative to today so the demo never goes stale.
import { env } from '../config/env.js'
import { EventStatus, UserRole } from '../generated/prisma/client.js'
import { logger } from '../lib/logger.js'
import { hashPassword } from '../lib/password.js'
import { prisma, type Db } from '../lib/prisma.js'

/** Shared by every demo account so the README can list them. */
const DEMO_PASSWORD = 'Password123!'

// `.test` is a reserved TLD (RFC 2606): these can never be someone's real address.
const USERS = [
  {
    key: 'customer1',
    email: 'customer1@crowdsafe.test',
    name: 'Nattapong Srisuk',
    role: UserRole.CUSTOMER,
  },
  {
    key: 'customer2',
    email: 'customer2@crowdsafe.test',
    name: 'Pimchanok Wongsa',
    role: UserRole.CUSTOMER,
  },
  { key: 'staff1', email: 'staff1@crowdsafe.test', name: 'Anan Rattanakorn', role: UserRole.STAFF },
  { key: 'staff2', email: 'staff2@crowdsafe.test', name: 'Suda Chaiyaporn', role: UserRole.STAFF },
  { key: 'admin', email: 'admin@crowdsafe.test', name: 'Wichai Admin', role: UserRole.ADMIN },
] as const

type UserKey = (typeof USERS)[number]['key']

// 20 active products = exactly 2 pages of 10, plus 1 soft-deleted one to test restore.
const PRODUCTS = [
  { name: 'AI CCTV Camera Kit (4 cameras + edge box)', unitPrice: '45000.00', totalStock: 10 },
  {
    name: 'Edge AI Analytics Box (works with existing CCTV)',
    unitPrice: '35000.00',
    totalStock: 12,
  },
  { name: 'PTZ AI Camera', unitPrice: '28000.00', totalStock: 8 },
  { name: 'Thermal Imaging Camera', unitPrice: '65000.00', totalStock: 4 },
  { name: 'PPE Detection Camera (helmet & vest)', unitPrice: '38000.00', totalStock: 6 },
  { name: 'Mobile CCTV Trailer (solar mast)', unitPrice: '120000.00', totalStock: 3 },
  { name: 'Body-Worn Camera', unitPrice: '6500.00', totalStock: 30 },
  { name: 'Surveillance Drone (4K)', unitPrice: '55000.00', totalStock: 5 },
  { name: 'Thermal Drone', unitPrice: '95000.00', totalStock: 3 },
  { name: 'Tethered Drone Station', unitPrice: '150000.00', totalStock: 2 },
  { name: 'Wireless Smoke Detector', unitPrice: '1800.00', totalStock: 60 },
  { name: 'Heat Sensor', unitPrice: '2200.00', totalStock: 50 },
  { name: 'Gas Leak Detector', unitPrice: '3500.00', totalStock: 25 },
  { name: 'Flood / Water Level Sensor', unitPrice: '4800.00', totalStock: 20 },
  { name: 'Air Quality Sensor (PM2.5)', unitPrice: '5500.00', totalStock: 15 },
  { name: 'Crowd Density Counter', unitPrice: '18000.00', totalStock: 10 },
  { name: 'Siren & Strobe Alarm', unitPrice: '7500.00', totalStock: 20 },
  { name: 'Emergency LED Message Sign', unitPrice: '22000.00', totalStock: 5 },
  { name: 'Two-Way Radio Set (10 units)', unitPrice: '25000.00', totalStock: 8 },
  { name: 'Portable Monitoring Station (mini IOC)', unitPrice: '85000.00', totalStock: 2 },
  { name: 'Analog CCTV Camera (legacy)', unitPrice: '3000.00', totalStock: 15, isActive: false },
] as const

type ProductName = (typeof PRODUCTS)[number]['name']

const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000
const BANGKOK_UTC_OFFSET = 7

/** `days` from today (Bangkok date) at `hour` o'clock Bangkok time. */
function daysFromNow(days: number, hour = 9): Date {
  const bangkokNow = new Date(Date.now() + BANGKOK_UTC_OFFSET * HOUR_MS)
  return new Date(
    Date.UTC(
      bangkokNow.getUTCFullYear(),
      bangkokNow.getUTCMonth(),
      bangkokNow.getUTCDate() + days,
      hour - BANGKOK_UTC_OFFSET,
    ),
  )
}

type SeedEvent = {
  name: string
  location: string
  customer: UserKey
  staff: UserKey | null
  status: EventStatus
  prepareStartAt: Date
  startAt: Date
  endAt: Date
  returnDueAt: Date
  attendees: number
  budget: string
  items: { product: ProductName; quantity: number }[]
}

// AI CCTV Camera Kit: 3 (Pattaya) + 4 (Countdown) = 7 in total, but the reservation windows
// don't overlap, so the peak is 4 → stock can go down to 4. PPE Detection Camera: 4 held by an
// OVERDUE event past its return date; they still count until the items come back.
const EVENTS: SeedEvent[] = [
  {
    name: 'Bangkok Countdown Festival',
    location: 'Central World Square, Bangkok',
    customer: 'customer1',
    staff: 'staff1',
    status: EventStatus.APPROVED,
    prepareStartAt: daysFromNow(8),
    startAt: daysFromNow(10),
    endAt: daysFromNow(12, 18),
    returnDueAt: daysFromNow(17, 18),
    attendees: 50000,
    budget: '600000.00',
    items: [
      { product: 'AI CCTV Camera Kit (4 cameras + edge box)', quantity: 4 },
      { product: 'Surveillance Drone (4K)', quantity: 2 },
      { product: 'Siren & Strobe Alarm', quantity: 6 },
    ],
  },
  {
    name: 'Chiang Mai Marathon',
    location: 'Tha Phae Gate, Chiang Mai',
    customer: 'customer2',
    staff: 'staff2',
    status: EventStatus.PREPARING,
    prepareStartAt: daysFromNow(-1),
    startAt: daysFromNow(2, 5),
    endAt: daysFromNow(2, 12),
    returnDueAt: daysFromNow(7, 12),
    attendees: 8000,
    budget: '250000.00',
    items: [
      { product: 'Crowd Density Counter', quantity: 4 },
      { product: 'Body-Worn Camera', quantity: 10 },
      { product: 'Two-Way Radio Set (10 units)', quantity: 3 },
    ],
  },
  {
    name: 'Pattaya Music Festival',
    location: 'Pattaya Beach, Chonburi',
    customer: 'customer1',
    staff: 'staff1',
    status: EventStatus.DEPLOYED,
    prepareStartAt: daysFromNow(-3),
    startAt: daysFromNow(-1, 16),
    endAt: daysFromNow(1, 23),
    returnDueAt: daysFromNow(6, 23),
    attendees: 20000,
    budget: '400000.00',
    items: [
      { product: 'AI CCTV Camera Kit (4 cameras + edge box)', quantity: 3 },
      { product: 'Thermal Drone', quantity: 1 },
      { product: 'Portable Monitoring Station (mini IOC)', quantity: 1 },
    ],
  },
  {
    name: 'Factory Safety Week',
    location: 'Amata City Industrial Estate, Rayong',
    customer: 'customer2',
    staff: 'staff2',
    status: EventStatus.OVERDUE,
    prepareStartAt: daysFromNow(-21),
    startAt: daysFromNow(-20),
    endAt: daysFromNow(-15, 17),
    returnDueAt: daysFromNow(-10, 17),
    attendees: 1200,
    budget: '200000.00',
    items: [
      { product: 'PPE Detection Camera (helmet & vest)', quantity: 4 },
      { product: 'Gas Leak Detector', quantity: 10 },
    ],
  },
  {
    name: 'Riverside Night Market',
    location: 'Asiatique The Riverfront, Bangkok',
    customer: 'customer1',
    staff: null,
    status: EventStatus.SUBMITTED,
    prepareStartAt: daysFromNow(29),
    startAt: daysFromNow(30, 17),
    endAt: daysFromNow(32, 23),
    returnDueAt: daysFromNow(37, 23),
    attendees: 3000,
    budget: '80000.00',
    items: [
      { product: 'Wireless Smoke Detector', quantity: 20 },
      { product: 'Heat Sensor', quantity: 10 },
    ],
  },
  {
    // Still lists the deactivated product: the form should warn about it (Step 4).
    name: 'Office Building Fire Drill',
    location: 'Sathorn Square, Bangkok',
    customer: 'customer2',
    staff: null,
    status: EventStatus.DRAFT,
    prepareStartAt: daysFromNow(44),
    startAt: daysFromNow(45, 10),
    endAt: daysFromNow(45, 15),
    returnDueAt: daysFromNow(50, 15),
    attendees: 500,
    budget: '30000.00',
    items: [
      { product: 'Analog CCTV Camera (legacy)', quantity: 4 },
      { product: 'Wireless Smoke Detector', quantity: 10 },
    ],
  },
]

type Actor = 'customer' | 'staff' | 'system'

/** Each step a seeded event took to reach its status, with when it happened. */
function historySteps(event: SeedEvent): { to: EventStatus; by: Actor; at: Date }[] {
  const now = Date.now()
  const createdAt = Math.min(now, event.prepareStartAt.getTime()) - 7 * DAY_MS
  const path: { to: EventStatus; by: Actor; at: number }[] = [
    { to: EventStatus.DRAFT, by: 'customer', at: createdAt },
    { to: EventStatus.SUBMITTED, by: 'customer', at: createdAt + HOUR_MS },
    { to: EventStatus.UNDER_REVIEW, by: 'staff', at: createdAt + DAY_MS },
    { to: EventStatus.APPROVED, by: 'staff', at: createdAt + 2 * DAY_MS },
    { to: EventStatus.PREPARING, by: 'staff', at: event.prepareStartAt.getTime() },
    { to: EventStatus.DEPLOYED, by: 'staff', at: event.startAt.getTime() },
    { to: EventStatus.AWAITING_RETURN, by: 'system', at: event.endAt.getTime() },
    { to: EventStatus.OVERDUE, by: 'system', at: event.returnDueAt.getTime() },
  ]
  const last = path.findIndex((step) => step.to === event.status)
  if (last === -1) throw new Error(`No seed history path for status ${event.status}`)
  // History is never in the future.
  return path.slice(0, last + 1).map((step) => ({ ...step, at: new Date(Math.min(step.at, now)) }))
}

async function wipe(db: Db) {
  // Children first: events → users and items → products are Restrict.
  await db.eventStatusHistory.deleteMany()
  await db.eventProductItem.deleteMany()
  await db.event.deleteMany()
  await db.refreshToken.deleteMany()
  await db.product.deleteMany()
  await db.user.deleteMany()
}

async function seed() {
  // Hash outside the transaction (argon2 is deliberately slow); one hash per user, each with its own salt.
  const users = await Promise.all(
    USERS.map(async ({ key, email, name, role }) => ({
      key,
      data: { email, name, role, passwordHash: await hashPassword(DEMO_PASSWORD) },
    })),
  )

  await prisma.$transaction(
    async (tx) => {
      await wipe(tx)

      const userIds = {} as Record<UserKey, string>
      for (const { key, data } of users) {
        userIds[key] = (await tx.user.create({ data, select: { id: true } })).id
      }

      const products = new Map<ProductName, { id: string; unitPrice: string }>()
      for (const data of PRODUCTS) {
        const { id } = await tx.product.create({ data, select: { id: true } })
        products.set(data.name, { id, unitPrice: data.unitPrice })
      }

      for (const event of EVENTS) {
        const steps = historySteps(event)
        const actorId = (by: Actor): string | null => {
          if (by === 'customer') return userIds[event.customer]
          if (by === 'staff' && event.staff) return userIds[event.staff]
          return null // SYSTEM (cron)
        }

        await tx.event.create({
          data: {
            name: event.name,
            location: event.location,
            customerId: userIds[event.customer],
            assignedStaffId: event.staff ? userIds[event.staff] : null,
            status: event.status,
            prepareStartAt: event.prepareStartAt,
            startAt: event.startAt,
            endAt: event.endAt,
            returnDueAt: event.returnDueAt,
            attendees: event.attendees,
            budget: event.budget,
            createdAt: steps[0]!.at,
            updatedAt: steps.at(-1)!.at,
            items: {
              create: event.items.map(({ product, quantity }) => {
                const { id, unitPrice } = products.get(product)!
                // Snapshot of name and price, as submit would record them.
                return { productId: id, quantity, productName: product, unitPrice }
              }),
            },
            statusHistories: {
              create: steps.map((step, i) => ({
                fromStatus: i === 0 ? null : steps[i - 1]!.to,
                toStatus: step.to,
                changedById: actorId(step.by),
                createdAt: step.at,
              })),
            },
          },
        })
      }
    },
    { timeout: 30_000 },
  )

  logger.info(
    `Seeded ${USERS.length} users, ${PRODUCTS.length} products, ${EVENTS.length} events. ` +
      `Demo password for every account: ${DEMO_PASSWORD}`,
  )
}

if (env.NODE_ENV === 'production') {
  logger.fatal('Refusing to seed: NODE_ENV is production and seeding deletes all data')
  process.exitCode = 1
} else {
  try {
    await seed()
  } finally {
    await prisma.$disconnect()
  }
}
