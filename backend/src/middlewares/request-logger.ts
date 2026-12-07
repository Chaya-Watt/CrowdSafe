// log ทุก request (method, url, status, เวลาที่ใช้) พร้อม request id
// - request id: ใช้ค่าจาก header X-Request-Id ถ้ามี (เช่น proxy ใส่มา) ไม่งั้นสร้างใหม่
//   แล้วส่งกลับใน response header → ผู้ใช้แจ้งปัญหามาพร้อม id ก็ค้น log เจอทันที
// - ทุก handler ใช้ req.log ได้ ซึ่งแนบ request id ให้ทุกบรรทัดอัตโนมัติ
import { randomUUID } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import { pinoHttp } from 'pino-http'
import { logger } from '../lib/logger.js'

// ใช้ path เต็มเสมอ: ระหว่างอยู่ใน sub-router (เช่น /api → /auth) Express ตัด req.url เหลือแค่ "/register"
// แต่เก็บของเต็มไว้ที่ originalUrl ("/api/auth/register")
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
  // health ถูก ping บ่อย (monitor/deploy) → ไม่ต้อง log ให้รก
  autoLogging: { ignore: (req) => req.url === '/api/health' },
  // log เฉพาะที่จำเป็น (ค่าเริ่มต้นพิมพ์ header ทั้งหมด → ยาวและเสี่ยงหลุดข้อมูล)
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
  // 4xx = ความผิดของ client (warn), 5xx = ของเรา (error)
  customLogLevel: (_req, res, err) => {
    if (err || res.statusCode >= 500) return 'error'
    if (res.statusCode >= 400) return 'warn'
    return 'info'
  },
})
