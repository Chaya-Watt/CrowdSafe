// Verifies the access token cookie and sets req.user. Trusts the JWT without a DB lookup,
// so a role change takes effect after at most ACCESS_TOKEN_TTL.
import type { Request, RequestHandler } from 'express'
import { errors } from 'jose'
import { unauthorized } from '../errors/app-error.js'
import type { AccessTokenPayload } from '../lib/jwt.js'
import { verifyAccessToken } from '../lib/jwt.js'
import { getAccessTokenCookie } from '../modules/auth/auth.cookies.js'

export const auth: RequestHandler = async (req, _res, next) => {
  const token = getAccessTokenCookie(req)
  if (!token) throw unauthorized()

  try {
    req.user = await verifyAccessToken(token)
  } catch (err) {
    // Distinct codes: TOKEN_EXPIRED → the client should call /auth/refresh; INVALID_TOKEN → log in again.
    if (err instanceof errors.JWTExpired)
      throw unauthorized('Access token expired', 'TOKEN_EXPIRED')
    if (err instanceof errors.JOSEError) throw unauthorized('Invalid access token', 'INVALID_TOKEN')
    throw err
  }

  next()
}

export const getAuthUser = (req: Request): AccessTokenPayload => {
  if (!req.user) {
    // A missing auth middleware in the route is our bug: fail loudly instead of acting anonymous.
    throw new Error('getAuthUser() called without auth middleware on this route')
  }
  return req.user
}
