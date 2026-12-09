import { Router } from 'express'
import { UserRole } from '../../generated/prisma/client.js'
import { auth } from '../../middlewares/auth.js'
import { requireRole } from '../../middlewares/require-role.js'
import * as usersController from './users.controller.js'

export const usersRouter = Router()

// Every user route needs a signed-in user; only routes declared below this line are covered.
usersRouter.use(auth)

// For the event queue's assignee filter and the admin's reassign menu.
usersRouter.get('/staff', requireRole(UserRole.STAFF, UserRole.ADMIN), usersController.listStaff)
