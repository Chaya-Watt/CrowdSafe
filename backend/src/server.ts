import { app } from './app.js'
import { env } from './config/env.js'
import { logger } from './lib/logger.js'
import { prisma } from './lib/prisma.js'

const server = app.listen(env.PORT, () => {
  logger.info(`🚀 API ready at http://localhost:${env.PORT}/api (${env.NODE_ENV})`)
})

// Graceful shutdown: stop accepting requests, let in-flight ones finish, close the DB pool.
// Force exit if it takes longer than 10s.
let shuttingDown = false

const shutdown = (signal: NodeJS.Signals) => {
  if (shuttingDown) return
  shuttingDown = true
  logger.info({ signal }, 'Shutting down...')

  setTimeout(() => {
    logger.error('Shutdown timed out, forcing exit')
    process.exit(1)
  }, 10_000).unref() // don't keep the process alive just for this timer

  server.close(() => {
    prisma
      .$disconnect()
      .then(() => {
        logger.info('Shutdown complete')
        process.exit(0)
      })
      .catch((err: unknown) => {
        logger.error({ err }, 'Error while disconnecting Prisma')
        process.exit(1)
      })
  })
}

process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
