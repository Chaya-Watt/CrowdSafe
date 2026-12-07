// Logger ตัวเดียวของทั้งแอป (ใช้แทน console.log)
// - production: เขียน log เป็น JSON บรรทัดละ 1 เหตุการณ์ → ระบบ log (Render, Datadog ฯลฯ) ค้น/กรองได้
// - development: pino-pretty แปลงเป็นสีและอ่านง่าย
// - test: ปิด log ไม่ให้รก output ของ test
import { pino } from 'pino'
import { env } from '../config/env.js'

export const logger = pino({
  level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL,
  // ห้ามมีข้อมูลลับใน log: cookie มี JWT อยู่ → เซ็นเซอร์ทิ้ง
  redact: {
    paths: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'],
    censor: '[REDACTED]',
  },
  ...(env.NODE_ENV === 'development' && {
    transport: {
      target: 'pino-pretty',
      options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
    },
  }),
})
