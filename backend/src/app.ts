// สร้างและตั้งค่า Express app (แต่ยังไม่ listen)
// แยกจาก server.ts เพื่อให้ test เรียก app ได้ตรงๆ โดยไม่ต้องเปิด port จริง
import express, { type ErrorRequestHandler, type RequestHandler } from 'express'
import { healthRouter } from './routes/health.routes.js'

export const app = express()

// ไม่บอกโลกภายนอกว่าใช้ Express (header X-Powered-By)
app.disable('x-powered-by')

// อ่าน JSON body (จำกัดขนาดกัน request ใหญ่ผิดปกติ)
app.use(express.json({ limit: '100kb' }))

// ───────────── Routes ─────────────
app.use('/api/health', healthRouter)

// ───────────── 404: ไม่เจอ route ─────────────
const notFound: RequestHandler = (req, res) => {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: `Route ${req.method} ${req.path} not found` },
  })
}
app.use(notFound)

// ───────────── Error handler กลาง ─────────────
// Express 5 ส่ง error จาก async handler (throw / Promise reject) มาที่นี่ให้เอง
// รูปแบบ error ตาม docs/api-endpoints.md: { error: { code, message, details? } }
// (Step 2 จะเพิ่ม AppError สำหรับ 400/401/403/404/409)
const errorHandler: ErrorRequestHandler = (err: unknown, _req, res, _next) => {
  // error จาก Express/body-parser เอง (เช่น JSON พัง → 400, body ใหญ่เกิน → 413)
  // มี status 4xx ติดมา = ความผิดของ client ไม่ใช่ server จึงไม่ควรตอบ 500
  // (err เป็น unknown → ต้องเช็ค type ก่อนอ่าน property ทุกครั้ง)
  if (
    err instanceof Error &&
    'status' in err &&
    typeof err.status === 'number' &&
    err.status >= 400 &&
    err.status < 500
  ) {
    const code =
      'type' in err && err.type === 'entity.parse.failed' ? 'INVALID_JSON' : 'BAD_REQUEST'
    res.status(err.status).json({ error: { code, message: err.message } })
    return
  }

  console.error(err)
  res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' },
  })
}
app.use(errorHandler)
