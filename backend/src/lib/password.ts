// Hash / ตรวจรหัสผ่านด้วย argon2id (ตัวที่ OWASP แนะนำอันดับแรก)
// - salt สุ่มใหม่ทุกครั้ง → รหัสเดียวกันได้ hash ต่างกัน (กัน rainbow table)
// - ช้าและกิน RAM โดยตั้งใจ → เดารหัสได้ช้ามาก แม้ DB หลุด
// - ผลลัพธ์เป็นสตริงเดียวที่มีครบ: อัลกอริทึม + ค่าตั้งค่า + salt + hash
//   เช่น $argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash> → เก็บคอลัมน์ password_hash คอลัมน์เดียว
// ห่อไว้ในไฟล์นี้ที่เดียว: ถ้าเปลี่ยน library/ค่าตั้งค่า แก้ที่นี่ที่เดียว
import { randomUUID } from 'node:crypto'
import { hash, verify } from '@node-rs/argon2'

// ระบุค่าเองแม้จะตรงกับค่าเริ่มต้นของ library: ล็อกไม่ให้เปลี่ยนเงียบๆ ตอนอัปเกรด และอ่านแล้วรู้ทันที
// ค่าขั้นต่ำที่ OWASP แนะนำสำหรับ argon2id: RAM 19 MiB, 2 รอบ, 1 thread (~10-20ms ต่อครั้ง)
// (algorithm ค่าเริ่มต้นคือ Argon2id อยู่แล้ว — ไม่ระบุเพราะเป็น const enum ที่ import ข้ามโมดูลไม่ได้กับ isolatedModules)
const ARGON2_OPTIONS = {
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const

export const hashPassword = (plain: string): Promise<string> => hash(plain, ARGON2_OPTIONS)

/** คืน true ถ้ารหัสถูก (อ่าน salt และค่าตั้งค่าจาก hash ที่เก็บไว้เอง) */
export const verifyPassword = (passwordHash: string, plain: string): Promise<boolean> =>
  verify(passwordHash, plain)

// hash หลอก สร้างครั้งเดียวตอนโหลดไฟล์ (ค่าตั้งค่าเดียวกับของจริง → verify ใช้เวลาเท่ากัน)
const dummyHash = hashPassword(randomUUID())

/**
 * ใช้ตอน login: ถ้าไม่พบ user (passwordHash เป็น null/undefined) ก็ยัง verify กับ hash หลอกแล้วคืน false
 * กัน timing attack — ถ้าตอบทันทีเมื่อไม่พบ email จะเร็วกว่ากรณีรหัสผิดชัดเจน
 * คนร้ายจับเวลาตอบแล้วรู้ได้ว่า email ไหนมีในระบบ (user enumeration)
 */
export const verifyPasswordOrDummy = async (
  passwordHash: string | null | undefined,
  plain: string,
): Promise<boolean> => {
  if (passwordHash) return verifyPassword(passwordHash, plain)
  await verifyPassword(await dummyHash, plain)
  return false
}
