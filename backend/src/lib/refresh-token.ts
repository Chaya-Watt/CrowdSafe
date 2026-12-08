// refresh token = สตริงสุ่มล้วน (opaque) ไม่ใช่ JWT — ไม่มีข้อมูลข้างใน ต้องค้นใน DB เสมอ จึงยกเลิกได้
// DB เก็บแค่ SHA-256 ของมัน: ถ้า DB หลุด คนร้ายได้แค่ hash ซึ่งเอาไปใช้แทน token ไม่ได้
//
// ทำไม SHA-256 (เร็ว) ไม่ใช่ argon2 (ช้า) แบบรหัสผ่าน:
// - token สุ่ม 256 bit → ไล่เดาไม่ไหวอยู่แล้วต่อให้ hash เร็วแค่ไหน (รหัสผ่านคนตั้งเองจึงเดาได้ ต้องใช้แบบช้า)
// - SHA-256 ได้ผลเดิมทุกครั้ง (ไม่มี salt) → ค้นด้วย WHERE token_hash = ? และทำ unique index ได้
import { createHash, randomBytes } from 'node:crypto'

/** SHA-256 แบบ hex (64 ตัว ตรงกับคอลัมน์ token_hash char(64)) */
export const hashRefreshToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex')

/** สุ่ม token ใหม่ 32 bytes (256 bit) → token ส่งให้ผู้ใช้ใน cookie, tokenHash เก็บลง DB */
export const generateRefreshToken = (): { token: string; tokenHash: string } => {
  const token = randomBytes(32).toString('base64url')
  return { token, tokenHash: hashRefreshToken(token) }
}
