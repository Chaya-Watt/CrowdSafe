import { UserRole } from '../../generated/prisma/client.js'
import { prisma } from '../../lib/prisma.js'

/** Everyone who can be responsible for an event: staff and admins. */
export const listStaff = () =>
  prisma.user.findMany({
    where: { role: { in: [UserRole.STAFF, UserRole.ADMIN] } },
    select: { id: true, name: true, role: true },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  })
