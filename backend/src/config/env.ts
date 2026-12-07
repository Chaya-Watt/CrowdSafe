// อ่านและตรวจ environment variables ครั้งเดียวตอนเริ่มแอป
// ถ้าค่าไหนขาดหรือผิดรูปแบบ → แอป crash ทันทีพร้อมบอกว่าผิดตรงไหน (fail fast)
// ดีกว่าไปเจอ undefined กลางทางตอนมี request เข้ามา
import { z } from 'zod'

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.url(),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET ต้องยาวอย่างน้อย 32 ตัวอักษร'),
  CORS_ORIGIN: z.url(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  console.error('❌ Environment variables ไม่ถูกต้อง:')
  console.error(z.prettifyError(parsed.error))
  process.exit(1)
}

export const env = parsed.data
export type Env = typeof env
