import { z } from 'zod'
import { moneyString } from '../../lib/money.js'
import { paginationQuery } from '../../lib/pagination.js'
import { MAX_PREP_DAYS } from '../events/domain/schedule.js'

export const listProductsSchema = {
  query: z.object({
    ...paginationQuery,
    q: z.string().trim().max(100).optional(),
    // "true"/"false" (also 1/0, yes/no) → boolean. Admin only; checked in the service.
    includeInactive: z.stringbool().default(false),
  }),
}

// ISO 8601 with a timezone (e.g. "2026-12-20T11:00:00.000Z"), so the instant is never guessed.
const isoInstant = z.iso.datetime({ offset: true }).transform((value) => new Date(value))

export const availabilitySchema = {
  query: z
    .object({
      startAt: isoInstant,
      endAt: isoInstant,
      // Not z.coerce.number(): it reads an empty "prepDays=" as 0 instead of rejecting it.
      prepDays: z
        .string()
        .regex(/^\d+$/, 'Must be a whole number')
        .transform(Number)
        .pipe(z.number().max(MAX_PREP_DAYS)),
    })
    .refine((query) => query.endAt > query.startAt, {
      message: 'Must be after startAt',
      path: ['endAt'],
    }),
}

export const productIdSchema = {
  params: z.object({ id: z.uuid() }),
}

// JSON body: no z.coerce, so a wrong type ("5" for a number) is rejected instead of guessed.
const productFields = z.object({
  name: z.string().trim().min(1).max(200),
  totalStock: z.number().int().min(0).max(1_000_000),
  unitPrice: moneyString,
  // https only: the URL ends up in an <img src>; null clears it.
  imageUrl: z
    .url({ protocol: /^https$/ })
    .max(2048)
    .nullable(),
})

export const createProductSchema = {
  body: productFields.extend({ imageUrl: productFields.shape.imageUrl.optional() }),
}

export const updateProductSchema = {
  params: productIdSchema.params,
  body: productFields
    .partial()
    .extend({
      // Restore only: deactivating goes through DELETE, which checks that no event uses it.
      isActive: z.literal(true).optional(),
    })
    .refine((body) => Object.keys(body).length > 0, 'Provide at least one field to update'),
}

export type ListProductsQuery = z.output<typeof listProductsSchema.query>
export type AvailabilityQuery = z.output<typeof availabilitySchema.query>
export type CreateProductInput = z.output<typeof createProductSchema.body>
export type UpdateProductInput = z.output<typeof updateProductSchema.body>
