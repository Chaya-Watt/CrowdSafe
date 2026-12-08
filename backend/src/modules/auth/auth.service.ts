// Business logic ของ auth — ไม่รู้จัก req/res (เรียกจากที่ไหนก็ได้ เช่น seed, test)
import { env } from '../../config/env.js'
import { conflict, unauthorized } from '../../errors/app-error.js'
import { Prisma, UserRole } from '../../generated/prisma/client.js'
import type { User } from '../../generated/prisma/client.js'
import { signAccessToken } from '../../lib/jwt.js'
import { hashPassword, verifyPasswordOrDummy } from '../../lib/password.js'
import { prisma } from '../../lib/prisma.js'
import { generateRefreshToken } from '../../lib/refresh-token.js'
import type { LoginInput, RegisterInput } from './auth.schemas.js'

export type AuthTokens = { accessToken: string; refreshToken: string }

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

export const login = async (input: LoginInput) => {
  // ปกติ passwordHash ถูกซ่อนด้วย global omit (lib/prisma.ts) → ที่นี่ที่เดียวที่ขอมันออกมา
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    omit: { passwordHash: false },
  })

  // verify เสมอแม้ไม่พบ user (ใช้ hash หลอก) → เวลาตอบเท่ากันทุกกรณี
  const valid = await verifyPasswordOrDummy(user?.passwordHash, input.password)

  // ข้อความเดียวกันทั้ง "ไม่พบ email" และ "รหัสผิด" → เดาไม่ได้ว่า email ไหนสมัครไว้ (กัน user enumeration)
  if (!user || !valid) throw unauthorized('Invalid email or password', 'INVALID_CREDENTIALS')

  const { passwordHash: _passwordHash, ...safeUser } = user // ไม่ส่ง hash ออกจาก service
  const tokens = await issueTokens(safeUser)
  return { user: safeUser, ...tokens }
}

/**
 * ออก token คู่ใหม่: access (JWT อายุสั้น) + refresh (สุ่ม เก็บ hash ใน DB)
 * ใช้ทั้งตอน login และ refresh
 */
export const issueTokens = async (user: Pick<User, 'id' | 'role'>): Promise<AuthTokens> => {
  const accessToken = await signAccessToken({ userId: user.id, role: user.role })

  const { token, tokenHash } = generateRefreshToken()
  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash,
      expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL * 1000), // TTL เป็นวินาที → Date ใช้ ms
    },
  })

  return { accessToken, refreshToken: token }
}
