// Zod schema ของ endpoint ใน auth — ใช้ทั้งใน route (validate) และ controller (getValidated)
import { z } from 'zod'

// ตัดช่องว่าง + แปลงเป็นตัวเล็กก่อน แล้วค่อยตรวจรูปแบบ (z.email().trim() จะตรวจก่อนตัด → ปฏิเสธ "  a@b.com ")
// ตัวเล็กเสมอ → Alice@x.com กับ alice@x.com เป็นบัญชีเดียวกัน
const email = z.string().trim().toLowerCase().pipe(z.email().max(255))

// จำกัดความยาวสูงสุดด้วย: กันส่งรหัสยาวมากๆ มาให้ server hash จนเปลือง CPU/RAM
const password = z.string().min(8, 'Password must be at least 8 characters').max(128)

export const registerSchema = {
  body: z.object({
    email,
    name: z.string().trim().min(1).max(100),
    password,
    // ไม่รับ role จาก body เลย: สมัครเองได้แค่ CUSTOMER (กันคนส่ง role: "ADMIN" มาเอง)
  }),
}

export const loginSchema = {
  body: z.object({
    email,
    // ไม่บังคับ min(8) ตอน login: ถ้าวันหน้าเพิ่มกฎรหัสผ่าน บัญชีเก่ายังต้อง login ได้
    // (ยังคง max ไว้ กันส่งรหัสยาวมากๆ มาให้ verify)
    password: z.string().min(1, 'Password is required').max(128),
  }),
}

export type RegisterInput = z.output<typeof registerSchema.body>
export type LoginInput = z.output<typeof loginSchema.body>
