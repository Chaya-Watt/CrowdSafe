// สร้าง/ตรวจ access token (JWT) — ใช้ HS256: เซ็นและตรวจด้วย JWT_SECRET ตัวเดียว
// เพราะมีแค่ backend นี้ที่ทั้งออกและตรวจ token (ถ้ามีหลาย service ที่ต้องตรวจ ค่อยเปลี่ยนเป็น RS256/EdDSA)
//
// payload มีแค่ sub (userId) + role — ห้ามใส่ข้อมูลลับ เพราะ JWT แค่ "เซ็น" ไม่ได้ "เข้ารหัส"
// ใครได้ token ไปก็ decode อ่าน payload ได้ (base64) แต่แก้ไม่ได้เพราะลายเซ็นจะไม่ตรง
import { errors, jwtVerify, SignJWT } from 'jose'
import { z } from 'zod'
import { env } from '../config/env.js'
import { UserRole } from '../generated/prisma/client.js'

const ALG = 'HS256'
const secret = new TextEncoder().encode(env.JWT_SECRET)

export type AccessTokenPayload = { userId: string; role: UserRole }

// ตรวจรูปร่าง payload ซ้ำ — ลายเซ็นถูกแปลว่าเราออกเอง แต่กันกรณีโค้ดเก่าออก token รูปแบบอื่นไว้
const claimsSchema = z.object({ sub: z.uuid(), role: z.enum(UserRole) })

export const signAccessToken = ({ userId, role }: AccessTokenPayload): Promise<string> =>
  new SignJWT({ role })
    .setProtectedHeader({ alg: ALG })
    .setSubject(userId) // sub = claim มาตรฐานของ JWT สำหรับ "token นี้เป็นของใคร"
    .setIssuedAt()
    .setExpirationTime(`${env.ACCESS_TOKEN_TTL}s`)
    .sign(secret)

/**
 * ตรวจลายเซ็น + วันหมดอายุ แล้วคืน payload
 * ไม่ผ่าน → throw error ของ jose (errors.JWTExpired = หมดอายุ, อื่นๆ = token ไม่ถูกต้อง)
 * ให้ auth middleware เป็นคนแปลงเป็น 401 (lib ไม่ควรรู้เรื่อง HTTP)
 */
export const verifyAccessToken = async (token: string): Promise<AccessTokenPayload> => {
  // ระบุ algorithms เสมอ กันการโจมตีแบบเปลี่ยน header เป็น alg อื่น (เช่น "none")
  const { payload } = await jwtVerify(token, secret, { algorithms: [ALG] })

  const claims = claimsSchema.safeParse(payload)
  if (!claims.success) throw new errors.JWTInvalid('Invalid access token payload')

  return { userId: claims.data.sub, role: claims.data.role }
}
