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
    // No "email exists?" check first: two concurrent requests could both pass it.
    // The unique constraint decides instead.
    return await prisma.user.create({
      data: {
        email: input.email,
        name: input.name,
        passwordHash,
        role: UserRole.CUSTOMER,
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
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    omit: { passwordHash: false },
  })

  const valid = await verifyPasswordOrDummy(user?.passwordHash, input.password)

  // Same response for unknown email and wrong password, to prevent user enumeration.
  if (!user || !valid) throw unauthorized('Invalid email or password', 'INVALID_CREDENTIALS')

  const { passwordHash: _passwordHash, ...safeUser } = user
  const tokens = await issueTokens(safeUser)
  return { user: safeUser, ...tokens }
}

/** Issues a new access token and a new refresh token (stored as a hash). Used by login and refresh. */
export const issueTokens = async (user: Pick<User, 'id' | 'role'>): Promise<AuthTokens> => {
  const accessToken = await signAccessToken({ userId: user.id, role: user.role })

  const { token, tokenHash } = generateRefreshToken()
  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash,
      expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL * 1000),
    },
  })

  return { accessToken, refreshToken: token }
}
