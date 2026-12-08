// Per-IP rate limits: a loose global one for all of /api, plus stricter ones on sensitive routes
// (a request counts in every limiter it passes). Relies on 'trust proxy' (app.ts) for the real client IP.
// The in-memory store is fine for a single instance; several instances would need a shared store (e.g. Redis).
import { rateLimit } from 'express-rate-limit'
import type { Options } from 'express-rate-limit'
import { env } from '../config/env.js'
import { tooManyRequests } from '../errors/app-error.js'

const MINUTE = 60 * 1000
const isTest = env.NODE_ENV === 'test'

const createLimiter = (options: Pick<Options, 'windowMs' | 'limit'> & Partial<Options>) =>
  rateLimit({
    standardHeaders: 'draft-8', // RateLimit-* and Retry-After headers
    legacyHeaders: false,
    skip: () => isTest,
    handler: (_req, _res, next) => next(tooManyRequests()), // same error format as everything else
    ...options,
  })

// Loose on purpose: users behind one office NAT share an IP. Mounted at /api, so req.path is relative to it.
export const apiLimiter = createLimiter({
  windowMs: MINUTE,
  limit: 300,
  skip: (req) => isTest || req.path === '/health', // pinged often by the host's health checks
})

// Only failed attempts count, so users who log in and out often are never blocked.
export const loginLimiter = createLimiter({
  windowMs: 15 * MINUTE,
  limit: 10,
  skipSuccessfulRequests: true,
})

export const registerLimiter = createLimiter({ windowMs: 60 * MINUTE, limit: 5 })

export const refreshLimiter = createLimiter({ windowMs: 15 * MINUTE, limit: 60 })
