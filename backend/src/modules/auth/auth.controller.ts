import type { RequestHandler } from 'express'
import { AppError } from '../../errors/app-error.js'
import { getAuthUser } from '../../middlewares/auth.js'
import { getValidated } from '../../middlewares/validate.js'
import { toUserDto } from '../users/users.dto.js'
import { clearAuthCookies, getRefreshTokenCookie, setAuthCookies } from './auth.cookies.js'
import { loginSchema, registerSchema } from './auth.schemas.js'
import * as authService from './auth.service.js'

// POST /api/auth/register
export const register: RequestHandler = async (req, res) => {
  const { body } = getValidated(req, registerSchema)
  const user = await authService.register(body)
  res.status(201).json({ data: toUserDto(user) })
}

// POST /api/auth/login
export const login: RequestHandler = async (req, res) => {
  const { body } = getValidated(req, loginSchema)
  const { user, ...tokens } = await authService.login(body)
  setAuthCookies(res, tokens) // tokens go in httpOnly cookies only, never in the body
  res.json({ data: toUserDto(user) })
}

// POST /api/auth/refresh
export const refresh: RequestHandler = async (req, res) => {
  const refreshToken = getRefreshTokenCookie(req)
  try {
    const { user, ...tokens } = await authService.refresh(refreshToken)
    setAuthCookies(res, tokens)
    res.json({ data: toUserDto(user) })
  } catch (err) {
    // 401: the cookie is useless, so drop it. 409 (REFRESH_CONFLICT): leave cookies alone —
    // another tab has just received new ones, and clearing them would log the user out.
    if (err instanceof AppError && err.status === 401) clearAuthCookies(res)
    throw err
  }
}

// GET /api/auth/me
export const me: RequestHandler = async (req, res) => {
  const { userId } = getAuthUser(req)
  const user = await authService.getMe(userId)
  res.json({ data: toUserDto(user) })
}

// POST /api/auth/logout
export const logout: RequestHandler = async (req, res) => {
  const refreshToken = getRefreshTokenCookie(req)
  await authService.logout(refreshToken)
  clearAuthCookies(res)
  res.status(204).end()
}
