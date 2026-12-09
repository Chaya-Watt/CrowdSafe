import { Router } from 'express'
import { UserRole } from '../../generated/prisma/client.js'
import { auth } from '../../middlewares/auth.js'
import { requireRole } from '../../middlewares/require-role.js'
import { validate } from '../../middlewares/validate.js'
import * as eventsController from './events.controller.js'
import {
  createEventSchema,
  eventIdSchema,
  listEventsSchema,
  updateEventSchema,
} from './events.schemas.js'

export const eventsRouter = Router()

// Every event route needs a signed-in user; only routes declared below this line are covered.
eventsRouter.use(auth)

// The event form is customers only. The state machine also checks ownership and status.
const customerOnly = requireRole(UserRole.CUSTOMER)

// Every role may read: the service limits what each user sees (customers: their own).
eventsRouter.get('/', validate(listEventsSchema), eventsController.list)
eventsRouter.post('/', customerOnly, validate(createEventSchema), eventsController.create)
eventsRouter.get('/:id', validate(eventIdSchema), eventsController.getById)
eventsRouter.patch('/:id', customerOnly, validate(updateEventSchema), eventsController.update)
eventsRouter.delete('/:id', customerOnly, validate(eventIdSchema), eventsController.remove)

// Status actions: each calls transitionStatus, which checks the state machine.
eventsRouter.post('/:id/submit', customerOnly, validate(eventIdSchema), eventsController.submit)
eventsRouter.post('/:id/cancel', customerOnly, validate(eventIdSchema), eventsController.cancel)
