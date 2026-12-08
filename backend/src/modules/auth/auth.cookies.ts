// ตั้ง/ลบ cookie ของ auth ไว้ที่เดียว (เป็นเรื่อง HTTP → ใช้จาก controller เท่านั้น ไม่ใช่ service)
// FE ไม่แตะ token เลย: เบราว์เซอร์แนบ cookie ไปกับ request เอง (FE ต้องเรียกด้วย credentials: "include")
import type { CookieOptions, Response } from 'express'
import { env } from '../../config/env.js'
import type { AuthTokens } from './auth.service.js'

export const ACCESS_TOKEN_COOKIE = 'access_token'
export const REFRESH_TOKEN_COOKIE = 'refresh_token'

// refresh token ส่งไปเฉพาะ /api/auth/* (refresh, logout) ไม่ติดไปกับทุก request → ลดโอกาสหลุด
const REFRESH_TOKEN_PATH = '/api/auth'

const baseOptions: CookieOptions = {
  httpOnly: true, // JS ในเบราว์เซอร์อ่านไม่ได้ → XSS ขโมย token ไม่ได้
  secure: env.NODE_ENV === 'production', // ส่งเฉพาะ HTTPS (dev ใช้ http://localhost จึงปิดไว้)
  sameSite: 'lax', // ไม่ส่ง cookie ไปกับ POST/fetch ที่มาจากเว็บอื่น → กัน CSRF
}

export const setAuthCookies = (res: Response, tokens: AuthTokens): void => {
  // maxAge ของ Express เป็น ms แต่ TTL ใน env เป็นวินาที (แปลงจาก "15m"/"7d" แล้ว) → × 1000
  res.cookie(ACCESS_TOKEN_COOKIE, tokens.accessToken, {
    ...baseOptions,
    path: '/',
    maxAge: env.ACCESS_TOKEN_TTL * 1000,
  })
  res.cookie(REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
    ...baseOptions,
    path: REFRESH_TOKEN_PATH,
    maxAge: env.REFRESH_TOKEN_TTL * 1000,
  })
}
