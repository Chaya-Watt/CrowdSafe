// Auth cookies. HTTP-only concern, so used from controllers, not services.
import type { CookieOptions, Request, Response } from 'express'
import { env } from '../../config/env.js'
import type { AuthTokens } from './auth.service.js'

export const ACCESS_TOKEN_COOKIE = 'access_token'
export const REFRESH_TOKEN_COOKIE = 'refresh_token'

// Only sent to /api/auth/* (refresh, logout), not with every request.
const REFRESH_TOKEN_PATH = '/api/auth'

const baseOptions: CookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production', // dev runs on http://localhost
  sameSite: 'lax',
}

export const setAuthCookies = (res: Response, tokens: AuthTokens): void => {
  // maxAge is in ms; TTLs are in seconds.
  res.cookie(ACCESS_TOKEN_COOKIE, tokens.accessToken, {
    ...baseOptions,
    path: '/',
    maxAge: env.ACCESS_TOKEN_TTL * 1000,
  })
  res.cookie(REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
    ...baseOptions,
    path: REFRESH_TOKEN_PATH,
    maxAge: env.REFRESH_TOKEN_TTL * 1000,
  })
}

// Browsers only clear a cookie when path (and the other attributes) match the ones it was set with.
export const clearAuthCookies = (res: Response): void => {
  res.clearCookie(ACCESS_TOKEN_COOKIE, { ...baseOptions, path: '/' })
  res.clearCookie(REFRESH_TOKEN_COOKIE, { ...baseOptions, path: REFRESH_TOKEN_PATH })
}

const readCookie = (req: Request, name: string): string | undefined => {
  const value: unknown = req.cookies[name]
  return typeof value === 'string' && value !== '' ? value : undefined
}

export const getAccessTokenCookie = (req: Request) => readCookie(req, ACCESS_TOKEN_COOKIE)
export const getRefreshTokenCookie = (req: Request) => readCookie(req, REFRESH_TOKEN_COOKIE)
