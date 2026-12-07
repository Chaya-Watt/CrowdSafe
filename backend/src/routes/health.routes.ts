import { Router } from "express";

export const healthRouter = Router();

// ใช้เช็คว่า server ทำงานอยู่ (เช่น ให้ Render/Railway ping ตอน deploy)
// Step 1.4 จะเพิ่มการเช็ค DB ด้วย SELECT 1
healthRouter.get("/", (_req, res) => {
  res.json({ status: "ok" });
});
