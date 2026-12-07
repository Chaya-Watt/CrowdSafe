// ตรวจ input ของ request ด้วย Zod ก่อนถึง controller
//
// ใช้คู่กัน 2 ที่ (schema ชุดเดียว → type ตรงกันเสมอ):
//   // modules/x/x.schemas.ts
//   export const createX = { body: z.object({ name: z.string() }) }
//   // x.routes.ts
//   router.post('/', validate(createX), controller.create)
//   // x.controller.ts
//   const { body } = getValidated(res, createX)   // body: { name: string } (มี type ครบ)
//
// ทำไมไม่เขียนทับ req.query: Express 5 ทำ req.query เป็น getter (อ่านอย่างเดียว)
// จึงเก็บค่าที่ผ่านการตรวจ (และแปลงชนิดแล้ว เช่น "2" → 2) ไว้ที่ res.locals.validated แทน
import type { RequestHandler, Response } from 'express'
import { z } from 'zod'
import { AppError } from '../errors/app-error.js'

export type RequestSchemas = {
  body?: z.ZodType
  params?: z.ZodType
  query?: z.ZodType
}

/** type ของค่าที่ผ่านการตรวจแล้ว ตาม schema ที่ส่งเข้ามา */
export type Validated<S extends RequestSchemas> = {
  [K in keyof S]: S[K] extends z.ZodType ? z.output<S[K]> : never
}

const PARTS = ['params', 'query', 'body'] as const

export const validate =
  (schemas: RequestSchemas): RequestHandler =>
  (req, res, next) => {
    const validated: Partial<Record<(typeof PARTS)[number], unknown>> = {}

    for (const part of PARTS) {
      const schema = schemas[part]
      if (!schema) continue

      const result = schema.safeParse(req[part])
      if (!result.success) {
        // บอกว่าผิดที่ส่วนไหน (body/params/query) และช่องไหน
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          `Invalid request ${part}`,
          z.flattenError(result.error),
        )
      }
      validated[part] = result.data
    }

    res.locals.validated = validated
    next()
  }

/** ดึงค่าที่ validate แล้ว (ส่ง schema ชุดเดียวกับที่ใช้ใน route เพื่อให้ได้ type ที่ถูก) */
export const getValidated = <S extends RequestSchemas>(res: Response, _schemas: S) =>
  res.locals.validated as Validated<S>
