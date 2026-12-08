// Expected errors thrown on purpose. The central error handler turns them into
// { error: { code, message, details? } }; anything else becomes a 500.

export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message)
    this.name = 'AppError'
  }
}

export const badRequest = (message: string, code = 'BAD_REQUEST', details?: unknown) =>
  new AppError(400, code, message, details)

/** Not logged in, or the token is invalid/expired. */
export const unauthorized = (message = 'Authentication required', code = 'UNAUTHORIZED') =>
  new AppError(401, code, message)

/** Logged in but not allowed. */
export const forbidden = (message = 'You do not have permission', code = 'FORBIDDEN') =>
  new AppError(403, code, message)

/** Missing, or not yours — don't reveal that it exists (prevents IDOR probing). */
export const notFound = (message = 'Resource not found', code = 'NOT_FOUND') =>
  new AppError(404, code, message)

/** Conflicts with current state: not enough stock, invalid transition, changed by someone else. */
export const conflict = (message: string, code = 'CONFLICT', details?: unknown) =>
  new AppError(409, code, message, details)

export const tooManyRequests = (
  message = 'Too many requests, please try again later',
  code = 'TOO_MANY_REQUESTS',
) => new AppError(429, code, message)
