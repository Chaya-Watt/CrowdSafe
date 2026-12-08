// Logs every request with a request id (taken from X-Request-Id if present) and echoes it back
// in the response header. Handlers log via req.log, which includes the id automatically.
import { randomUUID } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import { pinoHttp } from 'pino-http'
import { logger } from '../lib/logger.js'

// Inside a sub-router Express trims req.url (e.g. "/register"); originalUrl keeps the full path.
const fullUrl = (req: IncomingMessage) =>
  'originalUrl' in req && typeof req.originalUrl === 'string' ? req.originalUrl : req.url

export const requestLogger = pinoHttp({
  logger,
  genReqId: (req, res) => {
    const incoming = req.headers['x-request-id']
    const id = typeof incoming === 'string' && incoming.length <= 100 ? incoming : randomUUID()
    res.setHeader('X-Request-Id', id)
    return id
  },
  autoLogging: { ignore: (req) => req.url === '/api/health' },
  // The defaults log every header: noisy and risks leaking data.
  serializers: {
    req: (req: { id: string; method: string; url: string }) => ({
      id: req.id,
      method: req.method,
      url: req.url,
    }),
    res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
  },
  customSuccessMessage: (req, res, responseTime) =>
    `${req.method} ${fullUrl(req)} ${res.statusCode} ${Math.round(responseTime)}ms`,
  customErrorMessage: (req, res) => `${req.method} ${fullUrl(req)} ${res.statusCode} failed`,
  customLogLevel: (_req, res, err) => {
    if (err || res.statusCode >= 500) return 'error'
    if (res.statusCode >= 400) return 'warn'
    return 'info'
  },
})
