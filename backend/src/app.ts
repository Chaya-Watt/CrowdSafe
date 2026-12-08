// Builds the Express app without listening, so tests can use it without opening a port.
import cookieParser from 'cookie-parser'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { env } from './config/env.js'
import { errorHandler } from './middlewares/error-handler.js'
import { notFoundHandler } from './middlewares/not-found.js'
import { apiLimiter } from './middlewares/rate-limit.js'
import { requestLogger } from './middlewares/request-logger.js'
import { apiRouter } from './routes.js'

export const app = express()

app.disable('x-powered-by')

// Behind the host's proxy in production: trust one hop of X-Forwarded-* for client IP and HTTPS.
if (env.NODE_ENV === 'production') {
  app.set('trust proxy', 1)
}

// Order matters: the logger goes first so every request gets an id, even if a later middleware fails.
app.use(requestLogger)
app.use(helmet())
app.use(
  cors({
    origin: env.CORS_ORIGIN,
    credentials: true, // cookies cross-origin; requires an explicit origin, never '*'
  }),
)
// After cors, or the browser hides the 429 from the frontend (no CORS headers);
// before body parsing, so blocked requests cost nothing.
app.use('/api', apiLimiter)
app.use(express.json({ limit: '100kb' }))
app.use(cookieParser())

app.use('/api', apiRouter)

// Must come after all routes; the error handler must be last.
app.use(notFoundHandler)
app.use(errorHandler)
