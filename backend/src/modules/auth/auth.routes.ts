import { Router } from 'express'
import { auth } from '../../middlewares/auth.js'
import { loginLimiter, refreshLimiter, registerLimiter } from '../../middlewares/rate-limit.js'
import { validate } from '../../middlewares/validate.js'
import * as authController from './auth.controller.js'
import { loginSchema, registerSchema } from './auth.schemas.js'

export const authRouter = Router()

// Limiters go first so even invalid requests are counted.
authRouter.post('/register', registerLimiter, validate(registerSchema), authController.register)
authRouter.post('/login', loginLimiter, validate(loginSchema), authController.login)
authRouter.post('/refresh', refreshLimiter, authController.refresh) // no body; reads the refresh_token cookie
authRouter.post('/logout', authController.logout) // no auth required: must work with an expired access token
authRouter.get('/me', auth, authController.me)
