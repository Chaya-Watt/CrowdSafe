// Error ที่ "ตั้งใจ throw" ในแอป (เช่น ไม่พบข้อมูล, ไม่มีสิทธิ์, ของไม่พอ)
// errorHandler กลางจะแปลงเป็น HTTP response ตามรูปแบบใน docs/api-endpoints.md:
//   { error: { code, message, details? } }
// ส่วน error ที่ไม่ใช่ AppError = บั๊กที่ไม่ได้คาดไว้ → ตอบ 500 และไม่เผยรายละเอียด

export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message)
    this.name = 'AppError'
  }
}

// helper ให้ throw สั้นและอ่านง่าย เช่น  throw notFound('Event not found')
// code เปลี่ยนได้เมื่ออยากให้ FE แยกกรณี เช่น conflict('Not enough stock', 'INSUFFICIENT_STOCK', {...})

export const badRequest = (message: string, code = 'BAD_REQUEST', details?: unknown) =>
  new AppError(400, code, message, details)

/** ยังไม่ login / token หมดอายุ */
export const unauthorized = (message = 'Authentication required', code = 'UNAUTHORIZED') =>
  new AppError(401, code, message)

/** login แล้วแต่ไม่มีสิทธิ์ */
export const forbidden = (message = 'You do not have permission', code = 'FORBIDDEN') =>
  new AppError(403, code, message)

/** ไม่เจอ หรือไม่ใช่ของคุณ (ไม่บอกว่ามีอยู่จริง กัน IDOR) */
export const notFound = (message = 'Resource not found', code = 'NOT_FOUND') =>
  new AppError(404, code, message)

/** ขัดกับสถานะปัจจุบัน: ของไม่พอ, เปลี่ยนสถานะไม่ได้, มีคนเปลี่ยนไปก่อน */
export const conflict = (message: string, code = 'CONFLICT', details?: unknown) =>
  new AppError(409, code, message, details)
