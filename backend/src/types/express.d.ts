// Adds our own properties to Express's Request (declaration merging).
import type { AccessTokenPayload } from '../lib/jwt.js'

declare global {
  namespace Express {
    interface Request {
      /** Set by validate(); read it with getValidated(req, schema) for proper types. */
      validated?: Partial<Record<'body' | 'params' | 'query', unknown>>
      /** Set by the auth middleware; read it with getAuthUser(req). */
      user?: AccessTokenPayload
    }
  }
}

export {}
