// Business logic ของ auth — ไม่รู้จัก req/res (เรียกจากที่ไหนก็ได้ เช่น seed, test)
import { conflict } from '../../errors/app-error.js'
import { Prisma, UserRole } from '../../generated/prisma/client.js'
import { hashPassword } from '../../lib/password.js'
import { prisma } from '../../lib/prisma.js'
import type { RegisterInput } from './auth.schemas.js'

export const register = async (input: RegisterInput) => {
  const passwordHash = await hashPassword(input.password)

  try {
    // ไม่เช็ค "มี email นี้หรือยัง" ก่อน create เพราะ 2 request พร้อมกันอาจผ่านการเช็คทั้งคู่ (race condition)
    // ให้ unique constraint ใน DB เป็นตัวตัดสินแทน → ถูกต้องเสมอแม้กดพร้อมกัน
    return await prisma.user.create({
      data: {
        email: input.email,
        name: input.name,
        passwordHash,
        role: UserRole.CUSTOMER, // สมัครเองได้แค่ Customer เสมอ (ไม่รับ role จาก client)
      },
    })
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw conflict('Email is already registered', 'EMAIL_TAKEN')
    }
    throw err
  }
}
