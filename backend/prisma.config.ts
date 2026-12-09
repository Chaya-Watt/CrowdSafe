// Prisma 7: ค่าที่ Prisma CLI ใช้ (URL ของ DB, ที่อยู่ schema, migration, seed)
import 'dotenv/config'
import { defineConfig, env } from 'prisma/config'

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    // In src/ (not prisma/) so it is typechecked, linted and built like the rest of the app.
    seed: 'tsx src/db/seed.ts',
  },
  datasource: {
    url: env('DATABASE_URL'),
  },
})
