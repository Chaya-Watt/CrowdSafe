import { env } from '../../config/env.js'
import { conflict, unauthorized } from '../../errors/app-error.js'
import { Prisma, UserRole } from '../../generated/prisma/client.js'
import type { User } from '../../generated/prisma/client.js'
import { signAccessToken } from '../../lib/jwt.js'
import { logger } from '../../lib/logger.js'
import { hashPassword, verifyPasswordOrDummy } from '../../lib/password.js'
import { prisma } from '../../lib/prisma.js'
import type { Db } from '../../lib/prisma.js'
import { generateRefreshToken, hashRefreshToken } from '../../lib/refresh-token.js'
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

// A token revoked this recently was most likely rotated by a parallel request (e.g. another tab),
// not stolen. See docs/notes.md (refresh token).
const REFRESH_GRACE_PERIOD_MS = 10_000

const invalidRefreshToken = () =>
  unauthorized('Invalid or expired refresh token', 'INVALID_REFRESH_TOKEN')

const refreshConflict = () =>
  conflict('Refresh token was just rotated by another request', 'REFRESH_CONFLICT')

/**
 * Rotates the refresh token: revokes the presented one and issues a new pair.
 * Throws 401 INVALID_REFRESH_TOKEN, or 409 REFRESH_CONFLICT when a parallel refresh won the race.
 */
export const refresh = async (token: string | undefined) => {
  if (!token) throw invalidRefreshToken()

  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(token) },
    include: { user: true }, // fresh role from the DB, not from the old access token
  })
  if (!stored) throw invalidRefreshToken()

  if (stored.revokedAt) {
    if (Date.now() - stored.revokedAt.getTime() <= REFRESH_GRACE_PERIOD_MS) throw refreshConflict()

    // Reuse of an old token: assume it was stolen and end every session of this user.
    // Done outside any transaction — throwing inside one would roll the revoke back.
    await revokeAllUserTokens(stored.userId)
    logger.warn({ userId: stored.userId }, 'Refresh token reuse detected; all sessions revoked')
    throw invalidRefreshToken()
  }

  if (stored.expiresAt <= new Date()) throw invalidRefreshToken()

  return prisma.$transaction(async (tx) => {
    // Conditional update: if two requests race with the same token, only one gets count = 1.
    const { count } = await tx.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    })
    if (count === 0) throw refreshConflict()

    const tokens = await issueTokens(stored.user, tx)
    return { user: stored.user, ...tokens }
  })
}

/** Current user from the DB (fresh name/email/role). 401 if the account was deleted after the token was issued. */
export const getMe = async (userId: string) => {
  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) throw unauthorized('User no longer exists')
  return user
}

/** Revokes the presented refresh token. Idempotent: a missing, unknown or already-revoked token is ignored. */
export const logout = async (token: string | undefined) => {
  if (!token) return
  await prisma.refreshToken.updateMany({
    where: { tokenHash: hashRefreshToken(token), revokedAt: null },
    data: { revokedAt: new Date() },
  })
}

export const revokeAllUserTokens = (userId: string, db: Db = prisma) =>
  db.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  })

/** Issues a new access token and a new refresh token (stored as a hash). Used by login and refresh. */
export const issueTokens = async (
  user: Pick<User, 'id' | 'role'>,
  db: Db = prisma,
): Promise<AuthTokens> => {
  const accessToken = await signAccessToken({ userId: user.id, role: user.role })

  const { token, tokenHash } = generateRefreshToken()
  await db.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash,
      expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL * 1000),
    },
  })

  return { accessToken, refreshToken: token }
}
