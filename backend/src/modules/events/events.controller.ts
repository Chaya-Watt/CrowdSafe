import type { RequestHandler } from 'express'
import { getAuthUser } from '../../middlewares/auth.js'
import { getValidated } from '../../middlewares/validate.js'
import { toEventDetailDto, toEventSummaryDto } from './events.dto.js'
import { eventIdSchema, listEventsSchema } from './events.schemas.js'
import * as eventsService from './events.service.js'

// GET /api/events
export const list: RequestHandler = async (req, res) => {
  const { query } = getValidated(req, listEventsSchema)
  const { events, total } = await eventsService.listEvents(query, getAuthUser(req))
  res.json({
    data: events.map(toEventSummaryDto),
    meta: { page: query.page, pageSize: query.pageSize, total },
  })
}

// GET /api/events/:id
export const getById: RequestHandler = async (req, res) => {
  const { params } = getValidated(req, eventIdSchema)
  const detail = await eventsService.getEvent(params.id, getAuthUser(req))
  res.json({ data: toEventDetailDto(detail) })
}
