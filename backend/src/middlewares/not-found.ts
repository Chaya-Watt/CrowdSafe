import type { RequestHandler } from 'express'

// วางหลัง route ทั้งหมด: มาถึงตรงนี้ได้แปลว่าไม่มี route ไหนรับ request นี้
export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: `Route ${req.method} ${req.path} not found` },
  })
}
