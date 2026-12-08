// Single PrismaClient instance for the whole app.
import { PrismaClient } from '../generated/prisma/client.js'
import { PrismaPg } from '@prisma/adapter-pg'
import type { ITXClientDenyList } from '@prisma/client/runtime/client'
import { env } from '../config/env.js'

const adapter = new PrismaPg({
  connectionString: env.DATABASE_URL,
})

export const prisma = new PrismaClient({
  adapter,
  // Never select passwordHash by default so it can't leak into a response.
  // Opt in where needed (login) with omit: { passwordHash: false }.
  omit: { user: { passwordHash: true } },
})

/** Either `prisma` or the `tx` client inside `prisma.$transaction`, so services work in both. */
export type Db = Omit<typeof prisma, ITXClientDenyList>
