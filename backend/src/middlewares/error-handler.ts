// Error handler กลาง: ทุก error ที่ throw จาก route/middleware/service มาจบที่นี่
// Express 5 ส่ง error จาก async handler (throw / Promise reject) มาให้เอง ไม่ต้อง try/catch ทุก route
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
  // 1) error ที่เราตั้งใจ throw เอง
  if (err instanceof AppError) {
    return sendError(res, err.status, err.code, err.message, err.details)
  }

  // 2) input ไม่ผ่าน Zod → 400 พร้อมบอกว่าช่องไหนผิด
  if (err instanceof z.ZodError) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid input', z.flattenError(err))
  }

  // 3) error จาก Prisma ที่รู้ความหมาย
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      // ชน unique constraint เช่น email ซ้ำ (ไม่ส่ง err.meta เพราะมีชื่อตาราง/constraint ภายใน)
      // ถ้าอยากได้ข้อความเฉพาะ เช่น EMAIL_TAKEN ให้ service ดักแล้ว throw AppError เอง
      return sendError(res, 409, 'DUPLICATE', 'Resource already exists')
    }
    if (err.code === 'P2025') {
      // update/delete แถวที่ไม่มีอยู่
      return sendError(res, 404, 'NOT_FOUND', 'Resource not found')
    }
  }

  // 4) error จาก Express/body-parser เอง (JSON พัง → 400, body ใหญ่เกิน → 413)
  //    มี status 4xx ติดมา = ความผิดของ client ไม่ใช่ server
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

  // 5) ที่เหลือ = บั๊กที่ไม่ได้คาดไว้ → log ไว้ดู (พร้อม request id) แต่ไม่ส่งรายละเอียดให้ client
  req.log.error({ err }, 'Unhandled error')
  return sendError(res, 500, 'INTERNAL_ERROR', 'Something went wrong')
}
