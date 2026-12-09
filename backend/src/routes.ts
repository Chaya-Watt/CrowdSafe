import { Router } from 'express'
import { authRouter } from './modules/auth/auth.routes.js'
import { eventsRouter } from './modules/events/events.routes.js'
import { healthRouter } from './modules/health/health.routes.js'
import { productsRouter } from './modules/products/products.routes.js'
import { usersRouter } from './modules/users/users.routes.js'

export const apiRouter = Router()

apiRouter.use('/health', healthRouter)
apiRouter.use('/auth', authRouter)
apiRouter.use('/products', productsRouter)
apiRouter.use('/events', eventsRouter)
apiRouter.use('/users', usersRouter)
