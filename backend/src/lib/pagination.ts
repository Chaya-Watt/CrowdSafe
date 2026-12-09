// Shared `?page=&pageSize=` handling for list endpoints → { data, meta: { page, pageSize, total } }.
import { z } from 'zod'

/** Spread into a query schema: `z.object({ ...paginationQuery, q: ... })`. */
export const paginationQuery = {
  page: z.coerce.number().int().min(1).default(1),
  // Capped so one request can't pull the whole table.
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
}

export type PageQuery = { page: number; pageSize: number }

export type PageMeta = PageQuery & { total: number }

/** Pages count from 1, rows to skip from 0: page 2 of 10 skips the first 10 rows. */
export const toSkipTake = ({ page, pageSize }: PageQuery) => ({
  skip: (page - 1) * pageSize,
  take: pageSize,
})
