// Every error thrown in routes, middleware or services ends up here (Express 5 forwards async errors).
import type { ErrorRequestHandler, Response } from 'express'
import { z } from 'zod'
import { AppError } from '../errors/app-error.js'
import { Prisma } from '../generated/prisma/client.js'

const sendError = (
  res: Response,
  status: number,
  code: string,
  message: string,
  details?: unknown,
) => {
  res.status(status).json({ error: { code, message, details } })
}

export const errorHandler: ErrorRequestHandler = (err: unknown, req, res, _next) => {
  if (err instanceof AppError) {
    return sendError(res, err.status, err.code, err.message, err.details)
  }

  if (err instanceof z.ZodError) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid input', z.flattenError(err))
  }

  // Don't expose err.meta: it contains internal table/constraint names.
  // For a specific code (e.g. EMAIL_TAKEN), catch it in the service and throw an AppError.
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      return sendError(res, 409, 'DUPLICATE', 'Resource already exists')
    }
    if (err.code === 'P2025') {
      return sendError(res, 404, 'NOT_FOUND', 'Resource not found')
    }
  }

  // 4xx errors from Express/body-parser (malformed JSON → 400, body too large → 413).
  if (
    err instanceof Error &&
    'status' in err &&
    typeof err.status === 'number' &&
    err.status >= 400 &&
    err.status < 500
  ) {
    const code =
      'type' in err && err.type === 'entity.parse.failed' ? 'INVALID_JSON' : 'BAD_REQUEST'
    return sendError(res, err.status, code, err.message)
  }

  // Unexpected bug: log it with the request id, but don't leak details to the client.
  req.log.error({ err }, 'Unhandled error')
  return sendError(res, 500, 'INTERNAL_ERROR', 'Something went wrong')
}
