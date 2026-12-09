import { Router } from 'express'
import { auth } from '../../middlewares/auth.js'
import { validate } from '../../middlewares/validate.js'
import * as eventsController from './events.controller.js'
import { eventIdSchema, listEventsSchema } from './events.schemas.js'

export const eventsRouter = Router()

// Every event route needs a signed-in user; only routes declared below this line are covered.
eventsRouter.use(auth)

// Every role may call these: the service limits what each user sees (customers: their own).
eventsRouter.get('/', validate(listEventsSchema), eventsController.list)
eventsRouter.get('/:id', validate(eventIdSchema), eventsController.getById)
