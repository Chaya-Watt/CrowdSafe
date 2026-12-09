import { z } from 'zod'
import { paginationQuery } from '../../lib/pagination.js'

export const listProductsSchema = {
  query: z.object({
    ...paginationQuery,
    q: z.string().trim().max(100).optional(),
    // "true"/"false" (also 1/0, yes/no) → boolean. Admin only; checked in the service.
    includeInactive: z.stringbool().default(false),
  }),
}

export const productIdSchema = {
  params: z.object({ id: z.uuid() }),
}

export type ListProductsQuery = z.output<typeof listProductsSchema.query>
