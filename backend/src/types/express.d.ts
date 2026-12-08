// Adds our own properties to Express's Request (declaration merging).

declare global {
  namespace Express {
    interface Request {
      /** Set by validate(); read it with getValidated(req, schema) for proper types. */
      validated?: Partial<Record<'body' | 'params' | 'query', unknown>>
    }
  }
}

export {}
