// เพิ่ม property ของเราเองให้ Request ของ Express (declaration merging)
// TypeScript จะรวม interface นี้เข้ากับ Request เดิม → ใช้ req.validated ได้พร้อม type ทั่วทั้งโปรเจค
// (Step ถัดไปจะเพิ่ม req.user ที่ auth middleware ตั้งให้ ไว้ที่นี่ด้วย)

declare global {
  namespace Express {
    interface Request {
      /** ค่าที่ผ่าน validate() แล้ว — อ่านผ่าน getValidated(req, schema) เพื่อให้ได้ type ที่ถูก */
      validated?: Partial<Record<'body' | 'params' | 'query', unknown>>
    }
  }
}

// ทำให้ไฟล์นี้เป็น module (จำเป็นสำหรับ declare global)
export {}
