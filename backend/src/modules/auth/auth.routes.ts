import { Router } from 'express'
import { validate } from '../../middlewares/validate.js'
import * as authController from './auth.controller.js'
import { loginSchema, registerSchema } from './auth.schemas.js'

export const authRouter = Router()

// POST /api/auth/register — สมัครเป็น Customer
authRouter.post('/register', validate(registerSchema), authController.register)

// POST /api/auth/login — ตั้ง cookie access_token + refresh_token
authRouter.post('/login', validate(loginSchema), authController.login)
