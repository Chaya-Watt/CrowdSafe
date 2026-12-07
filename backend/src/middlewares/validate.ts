// ตรวจ input ของ request ด้วย Zod ก่อนถึง controller
//
// ใช้คู่กัน 2 ที่ (schema ชุดเดียว → type ตรงกันเสมอ):
//   // modules/x/x.schemas.ts
//   export const createX = { body: z.object({ name: z.string() }) }
//   // x.routes.ts
//   router.post('/', validate(createX), controller.create)
//   // x.controller.ts
//   const { body } = getValidated(req, createX)   // body: { name: string } (มี type ครบ)
//
// ทำไมไม่ใช้ req.body / req.query ตรงๆ ใน controller:
// - เป็นข้อมูลดิบ (type any) ยังไม่ผ่านการแปลง เช่น email ยังไม่ trim/lowercase, ?page=2 ยังเป็น "2"
// - Express 5 ทำ req.query เป็น getter (เขียนทับไม่ได้)
// → เก็บค่าที่ตรวจและแปลงแล้วของทั้ง 3 ส่วนไว้ที่ req.validated ที่เดียว (type ประกาศใน types/express.d.ts)
import type { Request, RequestHandler } from 'express'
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
  (req, _res, next) => {
    const validated: NonNullable<Request['validated']> = {}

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

    req.validated = validated
    next()
  }

/** ดึงค่าที่ validate แล้ว (ส่ง schema ชุดเดียวกับที่ใช้ใน route เพื่อให้ได้ type ที่ถูก) */
export const getValidated = <S extends RequestSchemas>(req: Request, _schemas: S): Validated<S> => {
  if (!req.validated) {
    // ลืมใส่ validate(schema) ใน route → เป็นบั๊กของเรา ให้พังเสียงดังแทนที่จะได้ undefined เงียบๆ
    throw new Error('getValidated() called without validate() middleware on this route')
  }
  return req.validated as Validated<S>
}
