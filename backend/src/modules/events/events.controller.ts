import type { RequestHandler } from 'express'
import { getAuthUser } from '../../middlewares/auth.js'
import { getValidated } from '../../middlewares/validate.js'
import { EventAction } from './domain/status-machine.js'
import { toEventDetailDto, toEventSummaryDto } from './events.dto.js'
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
import * as eventsService from './events.service.js'
import * as eventsStaff from './events.staff.service.js'
import * as eventsTransitions from './events.transitions.service.js'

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

// POST /api/events/:id/submit
export const submit: RequestHandler = async (req, res) => {
  const { params } = getValidated(req, eventIdSchema)
  const { detail, warnings } = await eventsTransitions.submitEvent(params.id, getAuthUser(req))
  // Short stock doesn't block submitting: the warnings tell the customer what staff will see.
  res.json({ data: toEventDetailDto(detail), warnings })
}

// POST /api/events/:id/cancel
export const cancel: RequestHandler = async (req, res) => {
  const { params } = getValidated(req, eventIdSchema)
  const detail = await eventsTransitions.cancelEvent(params.id, getAuthUser(req))
  res.json({ data: toEventDetailDto(detail) })
}

// POST /api/events/:id/start-review
export const startReview: RequestHandler = async (req, res) => {
  const { params } = getValidated(req, eventIdSchema)
  const detail = await eventsTransitions.startReview(params.id, getAuthUser(req))
  res.json({ data: toEventDetailDto(detail) })
}

// POST /api/events/:id/approve
export const approve: RequestHandler = async (req, res) => {
  const { params } = getValidated(req, eventIdSchema)
  const detail = await eventsTransitions.approveEvent(params.id, getAuthUser(req))
  res.json({ data: toEventDetailDto(detail) })
}

// POST /api/events/:id/reject
export const reject: RequestHandler = async (req, res) => {
  const { params, body } = getValidated(req, rejectEventSchema)
  const detail = await eventsTransitions.rejectEvent(params.id, body.reason, getAuthUser(req))
  res.json({ data: toEventDetailDto(detail) })
}

// POST /api/events/:id/return
export const markReturned: RequestHandler = async (req, res) => {
  const { params, body } = getValidated(req, returnEventSchema)
  const detail = await eventsTransitions.returnEvent(params.id, body.note, getAuthUser(req))
  res.json({ data: toEventDetailDto(detail) })
}

const plainAction =
  (action: eventsTransitions.PlainAction): RequestHandler =>
  async (req, res) => {
    const { params } = getValidated(req, eventIdSchema)
    const detail = await eventsTransitions.runPlainAction(params.id, action, getAuthUser(req))
    res.json({ data: toEventDetailDto(detail) })
  }

// POST /api/events/:id/{prepare,deploy,await-return,mark-overdue}
export const prepare = plainAction(EventAction.PREPARE)
export const deploy = plainAction(EventAction.DEPLOY)
export const awaitReturn = plainAction(EventAction.AWAIT_RETURN)
export const markOverdue = plainAction(EventAction.MARK_OVERDUE)

// PATCH /api/events/:id/schedule
export const updateSchedule: RequestHandler = async (req, res) => {
  const { params, body } = getValidated(req, scheduleSchema)
  const detail = await eventsStaff.updateSchedule(params.id, body, getAuthUser(req))
  res.json({ data: toEventDetailDto(detail) })
}

// PATCH /api/events/:id/assignee
export const assign: RequestHandler = async (req, res) => {
  const { params, body } = getValidated(req, assigneeSchema)
  const detail = await eventsStaff.assignStaff(params.id, body.staffId, getAuthUser(req))
  res.json({ data: toEventDetailDto(detail) })
}
