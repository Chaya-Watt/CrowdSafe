import type { RequestHandler } from 'express'
import { getValidated } from '../../middlewares/validate.js'
import { toUserDto } from '../users/users.dto.js'
import { setAuthCookies } from './auth.cookies.js'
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
