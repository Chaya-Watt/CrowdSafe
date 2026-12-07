// จุดเริ่มของโปรแกรม: เปิด port แล้วรอรับ request
import { app } from './app.js'
import { env } from './config/env.js'
import { logger } from './lib/logger.js'
import { prisma } from './lib/prisma.js'

const server = app.listen(env.PORT, () => {
  logger.info(`🚀 API ready at http://localhost:${env.PORT}/api (${env.NODE_ENV})`)
})

// ───────────── Graceful shutdown ─────────────
// Render/Docker ส่ง SIGTERM ตอน deploy ใหม่, Ctrl+C ส่ง SIGINT
// 1) หยุดรับ request ใหม่ แต่รอ request ที่ค้างอยู่ให้เสร็จ  2) ปิด connection pool ของ DB  3) ออก
// ถ้าค้างเกิน 10 วินาที (เช่น request ไม่ยอมจบ) → บังคับออก
let shuttingDown = false

const shutdown = (signal: NodeJS.Signals) => {
  if (shuttingDown) return
  shuttingDown = true
  logger.info({ signal }, 'Shutting down...')

  setTimeout(() => {
    logger.error('Shutdown timed out, forcing exit')
    process.exit(1)
  }, 10_000).unref() // unref: timer นี้ไม่ทำให้ process ค้างรอ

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
