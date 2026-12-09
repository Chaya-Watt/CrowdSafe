import type { RequestHandler } from 'express'
import { getAuthUser } from '../../middlewares/auth.js'
import { getValidated } from '../../middlewares/validate.js'
import { toEventDetailDto, toEventSummaryDto } from './events.dto.js'
import {
  createEventSchema,
  eventIdSchema,
  listEventsSchema,
  updateEventSchema,
} from './events.schemas.js'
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

// POST /api/events
export const create: RequestHandler = async (req, res) => {
  const { body } = getValidated(req, createEventSchema)
  const detail = await eventsService.createEvent(body, getAuthUser(req))
  res.status(201).json({ data: toEventDetailDto(detail) })
}

// PATCH /api/events/:id
export const update: RequestHandler = async (req, res) => {
  const { params, body } = getValidated(req, updateEventSchema)
  const detail = await eventsService.updateEvent(params.id, body, getAuthUser(req))
  res.json({ data: toEventDetailDto(detail) })
}

// DELETE /api/events/:id (drafts only)
export const remove: RequestHandler = async (req, res) => {
  const { params } = getValidated(req, eventIdSchema)
  await eventsService.deleteEvent(params.id, getAuthUser(req))
  res.status(204).end()
}
