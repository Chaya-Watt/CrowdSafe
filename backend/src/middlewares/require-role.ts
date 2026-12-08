// Use after auth:  router.post('/', auth, requireRole(UserRole.STAFF, UserRole.ADMIN), ...)
// Only checks the role; ownership/assignee checks belong in the service (they need the data).
import type { RequestHandler } from 'express'
import { forbidden } from '../errors/app-error.js'
import type { UserRole } from '../generated/prisma/client.js'
import { getAuthUser } from './auth.js'

// At least one role is required: requireRole() would silently forbid everyone.
export const requireRole =
  (...roles: [UserRole, ...UserRole[]]): RequestHandler =>
  (req, _res, next) => {
    const { role } = getAuthUser(req)
    if (!roles.includes(role)) throw forbidden()
    next()
  }
