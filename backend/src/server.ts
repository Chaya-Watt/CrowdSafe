// จุดเริ่มของโปรแกรม: เปิด port แล้วรอรับ request
import { env } from "./config/env.js";
import { app } from "./app.js";

const server = app.listen(env.PORT, () => {
  console.log(`🚀 API ready at http://localhost:${env.PORT}/api (${env.NODE_ENV})`);
});

// ปิดอย่างนุ่มนวล: หยุดรับ request ใหม่ แต่รอ request ที่ค้างอยู่ให้เสร็จก่อน
// (Render/Docker ส่ง SIGTERM ตอน deploy ใหม่ / Ctrl+C ส่ง SIGINT)
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    console.log(`${signal} received, shutting down...`);
    server.close(() => process.exit(0));
  });
}
