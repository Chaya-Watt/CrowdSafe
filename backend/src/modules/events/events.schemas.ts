import { z } from 'zod'
import { EventStatus } from '../../generated/prisma/enums.js'
import { moneyString } from '../../lib/money.js'
import { paginationQuery } from '../../lib/pagination.js'
import { MAX_PREP_DAYS, planSchedule } from './domain/schedule.js'

// ?status=A&status=B arrives as an array, a single ?status=A as a string: accept both.
const statusFilter = z
  .union([z.enum(EventStatus), z.array(z.enum(EventStatus)).min(1)])
  .transform((value) => (Array.isArray(value) ? value : [value]))

// ISO 8601 with a timezone (e.g. "2026-12-20T11:00:00.000Z"), so the instant is never guessed.
const isoInstant = z.iso.datetime({ offset: true }).transform((value) => new Date(value))

export const listEventsSchema = {
  query: z
    .object({
      ...paginationQuery,
      status: statusFilter.optional(),
      // Staff queue filters; ignored for customers, who only ever see their own events.
      assignee: z.union([z.literal('me'), z.literal('unassigned'), z.uuid()]).optional(),
      // Events taking place in [from, to): their dates overlap the range.
      from: isoInstant.optional(),
      to: isoInstant.optional(),
      q: z
        .string()
        .trim()
        .max(100)
        .optional()
        .transform((value) => value || undefined),
    })
    .refine((query) => !query.from || !query.to || query.from < query.to, {
      message: 'Must be after from',
      path: ['to'],
    }),
}

export const eventIdSchema = {
  params: z.object({ id: z.uuid() }),
}

export const MAX_ITEMS = 20

// JSON body: no z.coerce, so a wrong type ("5" for a number) is rejected instead of guessed.
const eventBody = z
  .object({
    name: z.string().trim().min(1).max(200),
    location: z.string().trim().min(1).max(500),
    startAt: isoInstant,
    endAt: isoInstant,
    prepDays: z.number().int().min(0).max(MAX_PREP_DAYS),
    attendees: z.number().int().min(1).max(1_000_000),
    budget: moneyString,
    items: z
      .array(
        z.object({
          productId: z.uuid(),
          quantity: z.number().int().min(1).max(1000),
        }),
      )
      .min(1)
      .max(MAX_ITEMS)
      // The DB has a unique (event_id, product_id) too; this gives a clear 400 instead of a 409.
      .refine(
        (items) => new Set(items.map((item) => item.productId)).size === items.length,
        'Each product can appear only once',
      ),
  })
  .refine((body) => body.endAt > body.startAt, {
    message: 'Must be after startAt',
    path: ['endAt'],
  })
  // Checked against the clock at request time: equipment can't be prepared in the past.
  .refine((body) => planSchedule(body).prepareStartAt >= new Date(), {
    message: 'Preparation would start in the past: pick a later start or fewer preparation days',
    path: ['startAt'],
  })

export const createEventSchema = { body: eventBody }

/** The form sends every field, and items replace the old list (dates must come together). */
export const updateEventSchema = { params: eventIdSchema.params, body: eventBody }

export const rejectEventSchema = {
  params: eventIdSchema.params,
  body: z.object({ reason: z.string().trim().min(1, 'A reason is required').max(1000) }),
}

// The note is optional, and so is the whole body (a bare POST arrives with none).
export const returnEventSchema = {
  params: eventIdSchema.params,
  body: z
    .object({ note: z.string().trim().max(1000).optional() })
    .optional()
    .transform((body) => body ?? {}),
}

// Staff move only the reservation window; the event dates are the customer's.
export const scheduleSchema = {
  params: eventIdSchema.params,
  body: z
    .object({
      prepDays: z.number().int().min(0).max(MAX_PREP_DAYS).optional(),
      returnDueAt: isoInstant.optional(),
    })
    .refine((body) => body.prepDays !== undefined || body.returnDueAt !== undefined, {
      message: 'Send prepDays, returnDueAt or both',
    }),
}

export const assigneeSchema = {
  params: eventIdSchema.params,
  body: z.object({ staffId: z.uuid() }),
}

export type ListEventsQuery = z.output<typeof listEventsSchema.query>
export type EventInput = z.output<typeof eventBody>
