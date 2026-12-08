// Access tokens: HS256 JWT with sub (userId) and role. Signed, not encrypted — never put secrets in the payload.
import { errors, jwtVerify, SignJWT } from 'jose'
import { z } from 'zod'
import { env } from '../config/env.js'
import { UserRole } from '../generated/prisma/client.js'

const ALG = 'HS256'
const secret = new TextEncoder().encode(env.JWT_SECRET)

export type AccessTokenPayload = { userId: string; role: UserRole }

const claimsSchema = z.object({ sub: z.uuid(), role: z.enum(UserRole) })

export const signAccessToken = ({ userId, role }: AccessTokenPayload): Promise<string> =>
  new SignJWT({ role })
    .setProtectedHeader({ alg: ALG })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${env.ACCESS_TOKEN_TTL}s`)
    .sign(secret)

/**
 * Throws jose errors on failure (errors.JWTExpired when expired); the auth middleware maps them to 401.
 */
export const verifyAccessToken = async (token: string): Promise<AccessTokenPayload> => {
  // Pin the algorithm so a forged header (e.g. alg: "none") is rejected.
  const { payload } = await jwtVerify(token, secret, { algorithms: [ALG] })

  const claims = claimsSchema.safeParse(payload)
  if (!claims.success) throw new errors.JWTInvalid('Invalid access token payload')

  return { userId: claims.data.sub, role: claims.data.role }
}
