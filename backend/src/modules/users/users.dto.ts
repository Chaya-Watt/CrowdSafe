// รูปแบบ User ที่ส่งออกทาง API (DTO = Data Transfer Object)
// เลือก field เองทุกครั้ง แทนการส่ง object จาก DB ตรงๆ → เพิ่มคอลัมน์ใหม่ใน DB ก็ไม่หลุดออก API เอง
import type { User } from '../../generated/prisma/client.js'

export type UserDto = Pick<User, 'id' | 'email' | 'name' | 'role'>

export const toUserDto = (user: UserDto): UserDto => ({
  id: user.id,
  email: user.email,
  name: user.name,
  role: user.role,
})
