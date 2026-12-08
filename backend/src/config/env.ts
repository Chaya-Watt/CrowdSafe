// Validates environment variables once at startup and fails fast if any are missing or invalid.
import { z } from 'zod'

const UNIT_SECONDS = { m: 60, h: 60 * 60, d: 24 * 60 * 60 } as const

// "15m" | "12h" | "7d" → seconds.
// prefault (not default) so the fallback also goes through the transform.
const duration = (fallback: `${number}${keyof typeof UNIT_SECONDS}`) =>
  z
    .string()
    .trim()
    .regex(/^[1-9]\d*[mhd]$/, 'ต้องเป็นตัวเลขตามด้วย m, h หรือ d เช่น 15m, 7d')
    .transform(
      (v) => Number.parseInt(v, 10) * UNIT_SECONDS[v.slice(-1) as keyof typeof UNIT_SECONDS],
    )
    .prefault(fallback)

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.url(),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET ต้องยาวอย่างน้อย 32 ตัวอักษร'),
  ACCESS_TOKEN_TTL: duration('15m'), // seconds
  REFRESH_TOKEN_TTL: duration('7d'), // seconds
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
