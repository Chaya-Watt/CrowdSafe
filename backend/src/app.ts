// สร้างและตั้งค่า Express app (แต่ยังไม่ listen)
// แยกจาก server.ts เพื่อให้ test เรียก app ได้ตรงๆ โดยไม่ต้องเปิด port จริง
import cookieParser from 'cookie-parser'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { env } from './config/env.js'
import { errorHandler } from './middlewares/error-handler.js'
import { notFoundHandler } from './middlewares/not-found.js'
import { requestLogger } from './middlewares/request-logger.js'
import { apiRouter } from './routes.js'

export const app = express()

// ไม่บอกโลกภายนอกว่าใช้ Express (header X-Powered-By)
app.disable('x-powered-by')

// production อยู่หลัง proxy ของ Render/Railway (HTTPS จบที่ proxy)
// → เชื่อ X-Forwarded-* 1 ชั้น ให้ Express รู้ IP จริงของ client (rate limit) และรู้ว่าเป็น HTTPS (secure cookie)
if (env.NODE_ENV === 'production') {
  app.set('trust proxy', 1)
}

// ───────────── Global middleware (ลำดับมีผล) ─────────────
app.use(requestLogger) // แรกสุด: ให้ทุก request มี request id และถูก log แม้ middleware ถัดไปจะ error
app.use(helmet()) // security headers
app.use(
  cors({
    origin: env.CORS_ORIGIN, // อนุญาตเฉพาะ frontend ของเรา
    credentials: true, // ให้ browser ส่ง/รับ cookie ข้าม origin ได้ (ต้องระบุ origin ตรงๆ ห้ามใช้ *)
  }),
)
app.use(express.json({ limit: '100kb' })) // อ่าน JSON body (จำกัดขนาดกัน request ใหญ่ผิดปกติ)
app.use(cookieParser()) // อ่าน cookie → req.cookies (JWT อยู่ในนี้)

// ทุก route อยู่ใต้ /api (ดู routes.ts)
app.use('/api', apiRouter)

// ลำดับสำคัญ: 404 ต้องอยู่หลัง route ทั้งหมด และ error handler ต้องอยู่ท้ายสุด
app.use(notFoundHandler)
app.use(errorHandler)
