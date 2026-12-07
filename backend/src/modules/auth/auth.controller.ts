// Controller: แปลง HTTP ↔ service (อ่าน input ที่ validate แล้ว, เลือก status code, map เป็น DTO)
import type { RequestHandler } from 'express'
import { getValidated } from '../../middlewares/validate.js'
import { toUserDto } from '../users/users.dto.js'
import { registerSchema } from './auth.schemas.js'
import * as authService from './auth.service.js'

// POST /api/auth/register
export const register: RequestHandler = async (req, res) => {
  const { body } = getValidated(req, registerSchema) // ข้อมูลขาเข้าที่ตรวจ+แปลงแล้ว (ไม่ใช้ req.body ดิบ)
  const user = await authService.register(body)
  res.status(201).json({ data: toUserDto(user) })
}
