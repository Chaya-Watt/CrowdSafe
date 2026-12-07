// สร้างและตั้งค่า Express app (แต่ยังไม่ listen)
// แยกจาก server.ts เพื่อให้ test เรียก app ได้ตรงๆ โดยไม่ต้องเปิด port จริง
import express from 'express'
import { errorHandler } from './middlewares/error-handler.js'
import { notFoundHandler } from './middlewares/not-found.js'
import { apiRouter } from './routes.js'

export const app = express()

// ไม่บอกโลกภายนอกว่าใช้ Express (header X-Powered-By)
app.disable('x-powered-by')

// อ่าน JSON body (จำกัดขนาดกัน request ใหญ่ผิดปกติ)
app.use(express.json({ limit: '100kb' }))

// ทุก route อยู่ใต้ /api (ดู routes.ts)
app.use('/api', apiRouter)

// ลำดับสำคัญ: 404 ต้องอยู่หลัง route ทั้งหมด และ error handler ต้องอยู่ท้ายสุด
app.use(notFoundHandler)
app.use(errorHandler)
