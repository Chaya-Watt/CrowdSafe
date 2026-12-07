import { Router } from "express";
import { prisma } from "../lib/prisma.js";

export const healthRouter = Router();

// ใช้เช็คว่า server และ DB ทำงานอยู่ (เช่น ให้ Render/Railway ping ตอน deploy)
// DB ล่ม → ตอบ 503 Service Unavailable เพื่อให้ระบบ monitor รู้ว่าแอปยังไม่พร้อม
healthRouter.get("/", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ok", db: "ok" });
  } catch (err) {
    console.error("Health check: database unreachable", err);
    res.status(503).json({ status: "error", db: "unreachable" });
  }
});
