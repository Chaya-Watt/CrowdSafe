import { Router } from 'express'
import { UserRole } from '../../generated/prisma/client.js'
import { auth } from '../../middlewares/auth.js'
import { requireRole } from '../../middlewares/require-role.js'
import { validate } from '../../middlewares/validate.js'
import * as eventsController from './events.controller.js'
import {
  assigneeSchema,
  createEventSchema,
  eventIdSchema,
  listEventsSchema,
  rejectEventSchema,
  returnEventSchema,
  scheduleSchema,
  updateEventSchema,
} from './events.schemas.js'

export const eventsRouter = Router()

// Every event route needs a signed-in user; only routes declared below this line are covered.
eventsRouter.use(auth)

// The event form is customers only. The state machine also checks ownership and status.
const customerOnly = requireRole(UserRole.CUSTOMER)
// Review and delivery. The state machine narrows it further (the assignee or an admin).
const staffOnly = requireRole(UserRole.STAFF, UserRole.ADMIN)
const adminOnly = requireRole(UserRole.ADMIN)

// Every role may read: the service limits what each user sees (customers: their own).
eventsRouter.get('/', validate(listEventsSchema), eventsController.list)
eventsRouter.post('/', customerOnly, validate(createEventSchema), eventsController.create)
eventsRouter.get('/:id', validate(eventIdSchema), eventsController.getById)
eventsRouter.patch('/:id', customerOnly, validate(updateEventSchema), eventsController.update)
eventsRouter.delete('/:id', customerOnly, validate(eventIdSchema), eventsController.remove)

// Status actions: each calls transitionStatus, which checks the state machine.
eventsRouter.post('/:id/submit', customerOnly, validate(eventIdSchema), eventsController.submit)
eventsRouter.post('/:id/cancel', customerOnly, validate(eventIdSchema), eventsController.cancel)

eventsRouter.post(
  '/:id/start-review',
  staffOnly,
  validate(eventIdSchema),
  eventsController.startReview,
)
eventsRouter.post('/:id/approve', staffOnly, validate(eventIdSchema), eventsController.approve)
eventsRouter.post('/:id/reject', staffOnly, validate(rejectEventSchema), eventsController.reject)
eventsRouter.post('/:id/prepare', staffOnly, validate(eventIdSchema), eventsController.prepare)
eventsRouter.post('/:id/deploy', staffOnly, validate(eventIdSchema), eventsController.deploy)
eventsRouter.post(
  '/:id/await-return',
  staffOnly,
  validate(eventIdSchema),
  eventsController.awaitReturn,
)
eventsRouter.post(
  '/:id/mark-overdue',
  staffOnly,
  validate(eventIdSchema),
  eventsController.markOverdue,
)
eventsRouter.post(
  '/:id/return',
  staffOnly,
  validate(returnEventSchema),
  eventsController.markReturned,
)

// Changes that keep the status: the reservation window, and (admin) who is responsible.
eventsRouter.patch(
  '/:id/schedule',
  staffOnly,
  validate(scheduleSchema),
  eventsController.updateSchedule,
)
eventsRouter.patch('/:id/assignee', adminOnly, validate(assigneeSchema), eventsController.assign)
