import { Router } from 'express'
import { prisma } from '../../lib/prisma.js'

export const healthRouter = Router()

// 503 when the DB is down, so the host's health check knows the app isn't ready.
healthRouter.get('/', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    res.json({ status: 'ok', db: 'ok' })
  } catch (err) {
    req.log.error({ err }, 'Health check: database unreachable')
    res.status(503).json({ status: 'error', db: 'unreachable' })
  }
})
