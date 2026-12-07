// สร้าง PrismaClient ตัวเดียวแล้ว import ไปใช้ทั้งแอป
// (ESM: import ไฟล์ในโปรเจคต้องลงท้าย .js แม้ไฟล์จริงจะเป็น .ts)
import { PrismaClient } from '../generated/prisma/client.js'
import { PrismaPg } from '@prisma/adapter-pg'
import { env } from '../config/env.js'

// Prisma 7: ต้องต่อ DB ผ่าน driver adapter (PostgreSQL ใช้ @prisma/adapter-pg)
// ใช้ env ที่ผ่าน Zod แล้ว แทน process.env.DATABASE_URL! (ไม่ต้องใช้ ! บังคับว่าไม่ใช่ undefined)
const adapter = new PrismaPg({
  connectionString: env.DATABASE_URL,
})

export const prisma = new PrismaClient({
  adapter,
  // ไม่ดึง passwordHash ออกมาโดยค่าเริ่มต้น → ไม่มีทางหลุดไปใน response โดยไม่ตั้งใจ
  // ที่ไหนต้องใช้จริง (login) ให้ขอเองด้วย omit: { passwordHash: false }
  omit: { user: { passwordHash: true } },
})
