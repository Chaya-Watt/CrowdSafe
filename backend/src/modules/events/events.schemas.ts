import { z } from 'zod'
import { EventStatus } from '../../generated/prisma/enums.js'
import { paginationQuery } from '../../lib/pagination.js'

// ?status=A&status=B arrives as an array, a single ?status=A as a string: accept both.
const statusFilter = z
  .union([z.enum(EventStatus), z.array(z.enum(EventStatus)).min(1)])
  .transform((value) => (Array.isArray(value) ? value : [value]))

export const listEventsSchema = {
  query: z.object({
    ...paginationQuery,
    status: statusFilter.optional(),
  }),
}

export const eventIdSchema = {
  params: z.object({ id: z.uuid() }),
}

export type ListEventsQuery = z.output<typeof listEventsSchema.query>
