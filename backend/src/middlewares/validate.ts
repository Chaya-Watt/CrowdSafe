// Validates params/query/body with Zod before the controller runs and stores the parsed values
// on req.validated. Controllers read them with getValidated(req, schema) — never the raw
// req.body/req.query, which are untransformed (and req.query is read-only in Express 5).
//
//   router.post('/', validate(createX), controller.create)
//   const { body } = getValidated(req, createX)
import type { Request, RequestHandler } from 'express'
import { z } from 'zod'
import { AppError } from '../errors/app-error.js'

export type RequestSchemas = {
  body?: z.ZodType
  params?: z.ZodType
  query?: z.ZodType
}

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

/** Pass the same schema used in the route to get the right types. */
export const getValidated = <S extends RequestSchemas>(req: Request, _schemas: S): Validated<S> => {
  if (!req.validated) {
    // A missing validate() in the route is our bug: fail loudly instead of returning undefined.
    throw new Error('getValidated() called without validate() middleware on this route')
  }
  return req.validated as Validated<S>
}
