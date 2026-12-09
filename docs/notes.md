# Notes — เหตุผลเบื้องหลังโค้ด

โน้ตอธิบาย "ทำไม" ของการตัดสินใจในโค้ด backend (ข้อ 1–14) และ frontend (ข้อ 15 ขึ้นไป) ใช้ทบทวนและเตรียมตอบคำถามสัมภาษณ์
comment ในโค้ดเก็บไว้แค่สิ่งที่ถ้าลบแล้วคนจะแก้ผิด ส่วนคำอธิบายเชิงแนวคิดอยู่ที่นี่

---

## 1. โครงสร้างแอป Express

### แยก `app.ts` กับ `server.ts`
- `app.ts` สร้างและตั้งค่า Express app อย่างเดียว ไม่เปิด port
- `server.ts` เป็นจุดเริ่มโปรแกรม: `listen`, graceful shutdown (และ cron ในอนาคต)
- ประโยชน์: test (supertest) import `app` ไปเรียกได้ตรงๆ โดยไม่ต้องเปิด port จริง

### ลำดับ global middleware (ลำดับมีผล)
1. `requestLogger` แรกสุด → ทุก request มี request id และถูก log แม้ middleware ถัดไปจะ error
2. `helmet()` → ตั้ง security headers (เช่น `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Strict-Transport-Security`, `X-Frame-Options`) กัน clickjacking, MIME sniffing ฯลฯ
3. `cors({ origin, credentials: true })` → อนุญาตเฉพาะ frontend ของเรา; `credentials: true` ให้เบราว์เซอร์ส่ง/รับ cookie ข้าม origin ได้ ซึ่ง**บังคับให้ระบุ origin ตรงๆ ห้ามใช้ `*`**
4. `express.json({ limit: '100kb' })` → จำกัดขนาด body กัน request ใหญ่ผิดปกติ (ใหญ่เกิน → 413)
5. `cookieParser()` → อ่าน cookie เป็น `req.cookies`
6. routes ใต้ `/api`
7. `notFoundHandler` ต้องอยู่**หลัง route ทั้งหมด** (มาถึงตรงนี้ = ไม่มี route ไหนรับ)
8. `errorHandler` ต้องอยู่**ท้ายสุด**

### อื่นๆ
- `app.disable('x-powered-by')` → ไม่บอกโลกภายนอกว่าใช้ Express (ลดข้อมูลให้คนโจมตี)
- `trust proxy = 1` (เฉพาะ production): Render/Railway มี proxy อยู่หน้าแอป (HTTPS จบที่ proxy) → เชื่อ header `X-Forwarded-*` 1 ชั้น ทำให้ Express รู้ IP จริงของ client (ใช้กับ rate limit) และรู้ว่าเป็น HTTPS (ใช้กับ secure cookie)
- `routes.ts` รวม router ทุก module ไว้ที่เดียว เพิ่มฟีเจอร์ใหม่ = เพิ่ม 1 บรรทัด

### Graceful shutdown
- Render/Docker ส่ง `SIGTERM` ตอน deploy ใหม่, Ctrl+C ส่ง `SIGINT`
- ขั้นตอน: (1) `server.close()` หยุดรับ request ใหม่แต่รอ request ที่ค้างอยู่ให้เสร็จ (2) `prisma.$disconnect()` ปิด connection pool (3) ออก
- ถ้าค้างเกิน 10 วินาที → บังคับออก; timer ใช้ `.unref()` เพื่อไม่ให้ตัว timer เองทำให้ process ค้างรอ

### Health check
- `GET /api/health` รัน `SELECT 1` เช็คว่า DB ต่อได้ ให้ระบบ deploy/monitor ping
- DB ล่ม → ตอบ **503 Service Unavailable** (ไม่ใช่ 200) ระบบ monitor จะรู้ว่าแอปยังไม่พร้อม
- ไม่ log request ของ health เพราะถูก ping บ่อย จะทำให้ log รก

---

## 2. Config (`config/env.ts`)
- อ่านและตรวจ env ด้วย Zod **ครั้งเดียวตอนเริ่มแอป** — ค่าไหนขาดหรือผิดรูปแบบ แอป crash ทันทีพร้อมบอกว่าผิดตรงไหน (**fail fast**) ดีกว่าไปเจอ `undefined` กลางทางตอนมี request
- ห้ามใช้ `process.env` ที่อื่น (ได้ type ที่ถูก และไม่ต้องใช้ `!`)
- TTL ของ token รับเป็น duration string (`15m`, `12h`, `7d`) แล้ว Zod แปลงเป็น**วินาที** (type เป็น `number`)
  - `.prefault()` แทน `.default()`: ใน Zod 4 `default` คืนค่าเริ่มต้นโดย**ข้าม** transform แต่ `prefault` ส่งค่าเริ่มต้นเข้าไป parse/transform ด้วย
  - ระวังหน่วย: JWT `exp` ใช้วินาที แต่ `res.cookie({ maxAge })` และ `Date.now()` ใช้ **ms** → ต้อง `× 1000`

---

## 3. Error handling
- `AppError(status, code, message, details?)` = error ที่ตั้งใจ throw (ไม่พบ, ไม่มีสิทธิ์, ของไม่พอ) พร้อม helper `badRequest/unauthorized/forbidden/notFound/conflict`
- Error handler กลางแปลงทุกอย่างเป็น `{ error: { code, message, details? } }`:
  | error | ผล |
  |---|---|
  | `AppError` | status ของมัน |
  | `ZodError` | 400 `VALIDATION_ERROR` + ช่องที่ผิด |
  | Prisma `P2002` (ชน unique) | 409 `DUPLICATE` |
  | Prisma `P2025` (update/delete แถวที่ไม่มี) | 404 |
  | error 4xx จาก body-parser | ส่งต่อ (JSON พัง → 400 `INVALID_JSON`, ใหญ่เกิน → 413) |
  | อื่นๆ | log พร้อม request id แล้วตอบ 500 `INTERNAL_ERROR` **ไม่เผยรายละเอียด** |
- ไม่ส่ง `err.meta` ของ Prisma เพราะมีชื่อตาราง/constraint ภายใน
- **Express 5** ส่ง error จาก async handler (throw / Promise reject) ไปที่ error handler เอง ไม่ต้อง try/catch ทุก route
- 404 vs 403 เมื่อไม่ใช่ของตัวเอง: ตอบ 404 เพื่อไม่บอกว่าข้อมูลนั้นมีอยู่จริง (กัน IDOR probing)

---

## 4. Validation (`middlewares/validate.ts`)
- schema ต่อ endpoint เป็น `{ body?, params?, query? }` ใช้ 2 ที่: route ใส่ `validate(schema)`, controller อ่านด้วย `getValidated(req, schema)` → schema ชุดเดียว type ตรงกันเสมอ
- เป็น **middleware** (ไม่ใช่เรียกใน controller) เพราะ input ผิดจะไม่ถึง controller เลย และลืมได้ยากกว่า
- ทำไมไม่อ่าน `req.body` / `req.query` ตรงๆ:
  - เป็นข้อมูลดิบ (type `any`) ยังไม่ผ่านการแปลง เช่น email ยังไม่ trim/lowercase, `?page=2` ยังเป็น `"2"`
  - Express 5 ทำ `req.query` เป็น getter อ่านอย่างเดียว เขียนทับไม่ได้
  - → เก็บค่าที่ตรวจแล้วไว้ที่ `req.validated` (ประกาศ type ใน `types/express.d.ts` ด้วย declaration merging)
- `getValidated` throw ถ้า route ลืมใส่ `validate()` → พังเสียงดังแทนที่จะได้ `undefined` เงียบๆ
- `z.object()` **ตัด field ที่ไม่ได้ประกาศทิ้งเงียบๆ** (strip) → ส่ง `"role": "ADMIN"` มาตอนสมัครก็ไม่หลุดถึง service
  - `z.strictObject()` จะตอบ 400 แทน แต่ไม่เลือกใช้ เพราะ FE ส่ง field เกินโดยไม่ตั้งใจได้บ่อย (เช่น `confirmPassword`) และความปลอดภัยเท่ากัน
- email: `z.string().trim().toLowerCase().pipe(z.email())` — ถ้าเขียน `z.email().trim()` จะตรวจรูปแบบ**ก่อน** trim แล้วปฏิเสธ `"  a@b.com "`; lowercase เสมอทำให้ `Alice@x.com` กับ `alice@x.com` เป็นบัญชีเดียวกัน
- รหัสผ่านมี `max(128)` กันส่งรหัสยาวมากๆ มาให้ server hash จนเปลือง CPU/RAM
- ตอน login **ไม่บังคับ `min(8)`**: ถ้าวันหน้าเพิ่มกฎรหัสผ่าน บัญชีเก่ายังต้อง login ได้

### ตั้งชื่อไฟล์
`<feature>.{routes,controller,service,schemas,dto}.ts` — `schemas` = Zod schema ขาเข้า (+ type ที่ derive), `dto` = รูปแบบข้อมูลขาออก

---

## 5. Logging
- ใช้ pino แทน `console.log`: production เขียน JSON บรรทัดละเหตุการณ์ → ระบบ log ค้น/กรองได้; dev ใช้ pino-pretty; test ปิด log
- **request id**: ใช้ค่าจาก header `X-Request-Id` ถ้ามี (จำกัด ≤ 100 ตัว) ไม่งั้นสุ่มใหม่ แล้วส่งกลับใน response header → ผู้ใช้แจ้งปัญหาพร้อม id ก็ค้น log เจอทันที; `req.log` แนบ id ให้ทุกบรรทัด
- **redact** cookie / authorization / set-cookie เพราะมี token → ห้ามมีข้อมูลลับใน log
- serializers log เฉพาะ id, method, url, statusCode (ค่าเริ่มต้นพิมพ์ header ทั้งหมด ยาวและเสี่ยงหลุดข้อมูล)
- log level: 5xx = `error` (ความผิดของเรา), 4xx = `warn` (ความผิดของ client)
- ใน sub-router Express ตัด `req.url` เหลือแค่ส่วนท้าย (`/register`) → ใช้ `req.originalUrl` (`/api/auth/register`) ในข้อความ log

---

## 6. Prisma 7
- ต้องต่อ DB ผ่าน driver adapter (`@prisma/adapter-pg`)
- PrismaClient ตัวเดียวทั้งแอป (`lib/prisma.ts`)
- import ไฟล์ในโปรเจคต้องลงท้าย `.js` แม้ไฟล์จริงเป็น `.ts` (ESM + NodeNext)
- **global `omit: { user: { passwordHash: true } }`** → ไม่ดึง hash ออกมาโดยค่าเริ่มต้น จึงไม่มีทางหลุดไปใน response โดยไม่ตั้งใจ; ที่ต้องใช้จริง (login) ขอเองด้วย `omit: { passwordHash: false }`
- DTO (`toUserDto`) เลือก field เองทุกครั้ง → เพิ่มคอลัมน์ใหม่ใน DB ก็ไม่หลุดออก API เอง
- `prisma migrate dev` ไม่รัน `generate` ให้แล้ว → ต้อง `npm run db:generate` ต่อทุกครั้ง

### Transaction และ type `Db`
- `prisma.$transaction(async (tx) => { ... })` (interactive transaction): ยืม connection 1 เส้น → `BEGIN` → callback จบปกติ `COMMIT`, throw → `ROLLBACK` ทั้งหมด
- **ใน transaction ต้องใช้ `tx` เสมอ** ถ้าเรียก `prisma` ตรงๆ จะไปใช้ connection อื่น → ไม่อยู่ใน transaction ไม่ถูก rollback และอาจค้าง (deadlock) ถ้ารอ row lock ที่ `tx` ถืออยู่
- service ที่ถูกเรียกทั้งเดี่ยวๆ และใน transaction จึงรับ client เป็นพารามิเตอร์ `db: Db = prisma` (default parameter → ไม่ส่งมาก็ได้ `prisma`)
- `tx` ไม่ใช่ type เดียวกับ `prisma`: Prisma ตัด `$connect`, `$disconnect`, `$on`, `$use`, `$extends` ออก (`ITXClientDenyList`) → `type Db = Omit<typeof prisma, ITXClientDenyList>` รับได้ทั้งคู่
- ไม่ใช้ `Prisma.TransactionClient` เพราะสร้างจาก client ค่าเริ่มต้นที่ไม่รู้จัก global `omit` ของเรา → type ของ user ไม่ตรง

---

## 7. รหัสผ่าน (argon2id)
- **hash ≠ encryption**: hash ย้อนกลับไม่ได้ ตรวจรหัสโดย hash ค่าที่ผู้ใช้กรอกแล้วเทียบ
- argon2id = ตัวที่ OWASP แนะนำอันดับแรก
  - **salt สุ่มใหม่ทุกครั้ง** → รหัสเดียวกันได้ hash ต่างกัน กัน rainbow table (ตาราง hash ที่คำนวณไว้ล่วงหน้า)
  - **ช้าและกิน RAM โดยตั้งใจ** (memory-hard) → แม้ DB หลุด คนร้ายเดารหัสได้ช้ามาก และใช้ GPU ช่วยได้ไม่มาก
  - ผลลัพธ์เป็นสตริงเดียวที่มีครบ: `$argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>` → เก็บคอลัมน์ `password_hash` คอลัมน์เดียว; `verify` อ่าน salt และค่าตั้งค่าจากสตริงนี้เอง
- ค่าตั้งค่า = ขั้นต่ำของ OWASP: RAM 19 MiB (`memoryCost: 19456`), 2 รอบ, 1 thread (~10–20ms ต่อครั้ง)
  - **ระบุค่าเองแม้ตรงกับค่าเริ่มต้นของ library** → อัปเกรดแล้วไม่เปลี่ยนเงียบๆ และอ่านโค้ดแล้วรู้ทันที
  - ไม่ระบุ `algorithm` เพราะค่าเริ่มต้นคือ Argon2id อยู่แล้ว และ enum ของมันเป็น `const enum` ที่ import ข้ามโมดูลไม่ได้เมื่อเปิด `isolatedModules`
- ใช้ `@node-rs/argon2` (มี prebuilt binary ไม่ต้องรัน install script)
- ห่อไว้ใน `lib/password.ts` ที่เดียว → เปลี่ยน library/ค่าตั้งค่า แก้ที่เดียว

---

## 8. Register
- สมัครเองได้แค่ `CUSTOMER` เสมอ ไม่รับ role จาก client
- **ไม่เช็ค "มี email นี้หรือยัง" ก่อน create** เพราะ 2 request พร้อมกันอาจผ่านการเช็คทั้งคู่ (race condition แบบ check-then-act) → ให้ unique constraint ใน DB ตัดสิน แล้วแปลง `P2002` เป็น 409 `EMAIL_TAKEN`

---

## 9. Login
- **กัน user enumeration**: ตอบข้อความเดียวกัน (`401 INVALID_CREDENTIALS "Invalid email or password"`) ทั้งกรณีไม่พบ email และรหัสผิด → เดาไม่ได้ว่า email ไหนสมัครไว้
- **กัน timing attack**: ถ้าไม่พบ email แล้วตอบทันที จะเร็วกว่ากรณีรหัสผิด (ที่ต้องรัน argon2) อย่างชัดเจน คนร้ายจับเวลาก็แยกออก → `verifyPasswordOrDummy` verify กับ **hash หลอก** (สร้างครั้งเดียวตอนโหลดไฟล์ ค่าตั้งค่าเดียวกับของจริง) ทำให้เวลาตอบเท่ากัน
  - ผลทดสอบจริง: ทั้งสองกรณี ~13–17ms; ถ้าไม่มี dummy hash กรณีไม่พบ email จะ ~1–2ms
- token ส่งใน **httpOnly cookie เท่านั้น** ไม่ใส่ใน response body

---

## 10. Access token (JWT)
- ใช้ library `jose`: ไม่มี dependency, async/Promise, มี type ในตัว, ESM
- **HS256** (เซ็นและตรวจด้วย `JWT_SECRET` ตัวเดียว) เพราะมีแค่ backend นี้ที่ทั้งออกและตรวจ token; ถ้ามีหลาย service ต้องตรวจ → เปลี่ยนเป็น RS256/EdDSA (private key เซ็น, public key ตรวจ)
- payload: `sub` (userId — claim มาตรฐานของ JWT สำหรับ "token นี้เป็นของใคร") + `role` + `iat`/`exp`
- **JWT แค่ "เซ็น" ไม่ได้ "เข้ารหัส"**: ใครได้ token ไปก็ decode (base64) อ่าน payload ได้ แต่แก้ไม่ได้เพราะลายเซ็นจะไม่ตรง → ห้ามใส่ข้อมูลลับ
- **ระบุ `algorithms: ['HS256']` ตอน verify เสมอ**: กันช่องโหว่ `alg: none` (คนร้ายเปลี่ยน header เป็น `none` แล้วลบลายเซ็น) ซึ่งเคยเกิดกับ JWT library หลายตัว
- ตรวจรูปร่าง payload ซ้ำด้วย Zod (`sub` เป็น uuid, `role` เป็น enum)
- verify ไม่ผ่าน → throw error ของ jose (`JWTExpired` = หมดอายุ, อื่นๆ = ไม่ถูกต้อง); `lib/` ไม่รู้เรื่อง HTTP → auth middleware เป็นคนแปลงเป็น 401 (`TOKEN_EXPIRED` ให้ FE รู้ว่าต้อง refresh)
- ผลทดสอบ: token ถูกแก้ payload / หมดอายุ / เซ็นด้วย secret อื่น / `alg: none` / payload ผิดรูป → ถูกปฏิเสธทั้งหมด

---

## 11. Refresh token
### ทำไมต้องมี
access token เป็น JWT ที่ server ไม่ได้เก็บ → **ยกเลิกไม่ได้**จนกว่าจะหมดอายุ จึงแยกเป็น 2 ตัว:

| | access token | refresh token |
|---|---|---|
| รูปแบบ | JWT (ตรวจได้ไม่ต้องแตะ DB) | สตริงสุ่ม (opaque) |
| อายุ | สั้น 15 นาที | ยาว 7 วัน |
| cookie path | `/` (ทุก request) | `/api/auth` (refresh, logout เท่านั้น → ลดโอกาสหลุด) |
| เก็บที่ server | ไม่เก็บ | เก็บ **hash** ใน `refresh_tokens` → ยกเลิกได้ |

ถ้าตั้ง access token อายุยาว (เช่น 1 วัน): token หลุด / logout / Admin ลด role → สิทธิ์เก่าค้างได้นานถึง 1 วัน (เพราะ `role` อยู่ใน JWT) ประโยชน์ของ refresh token จะหายไป ค่าที่ใช้กันทั่วไปคือ 5–15 นาที

### Flow
access หมดอายุ → API ตอบ 401 → FE เรียก `POST /api/auth/refresh` → ได้ token คู่ใหม่ → ส่ง request เดิมซ้ำ

### เก็บเป็น hash (SHA-256)
- refresh token ทำหน้าที่เหมือนรหัสผ่าน (ถือไว้ขอ access token ใหม่ได้ 7 วัน) ถ้า DB หลุดแล้วเก็บตรงๆ คนร้ายเอาไปใช้ได้ทันที
- **ทำไม SHA-256 (เร็ว) ไม่ใช่ argon2 (ช้า)**:
  | | รหัสผ่าน | refresh token |
  |---|---|---|
  | ที่มา | คนตั้ง เดาได้ | เครื่องสุ่ม 256 bit |
  | ถ้า hash เร็ว | ไล่เดาได้พันล้านครั้ง/วินาที → ต้องช้า | ไล่ครบ 2²⁵⁶ ไม่ไหวอยู่แล้ว → เร็วได้ |
  | การค้น | หา user จาก email แล้ว verify | `WHERE token_hash = sha256(token)` ได้ทันที |
- argon2 มี salt สุ่ม → hash ไม่เคยซ้ำ ค้นด้วย `=` ไม่ได้; SHA-256 ได้ผลเดิมทุกครั้ง จึงทำ unique index ได้

### Rotation + reuse detection
- refresh token แต่ละตัว**ใช้ได้ครั้งเดียว** ใช้แล้วถูก revoke และออกตัวใหม่
- ถ้ามีคนเอาตัวที่ revoke แล้วมาใช้ซ้ำ = token ถูกขโมย → revoke **ทุก token ของ user** (login ใหม่ทุกเครื่อง)
- **ไม่มี `family_id`** (ตัดสินใจแล้ว): login หลายเครื่องได้ปกติเพราะ 1 login = 1 แถว และ logout เฉพาะเครื่องได้ (revoke ด้วย hash) สิ่งที่เสียไปคือ ตัดได้แค่ทุก session (ไม่ใช่เฉพาะ session ที่โดนขโมย) และทำหน้า "อุปกรณ์ที่ login อยู่" ไม่ได้
- `revoked_at` เป็น timestamp แทน boolean → รู้ว่าเกิดเมื่อไหร่ (และใช้คำนวณ grace period)

### `POST /api/auth/refresh` (flow)
1. ไม่มี cookie / ไม่พบ hash / หมดอายุ → 401 `INVALID_REFRESH_TOKEN` + ลบ cookie
2. พบแต่ถูก revoke แล้ว:
   - revoke ไม่เกิน 10 วินาที → 409 `REFRESH_CONFLICT` (ดูหัวข้อถัดไป)
   - เกินกว่านั้น → ถือว่าถูกขโมย: revoke ทุก token ของ user + log warn → 401
3. ใช้ได้ → transaction: revoke ตัวเก่า + สร้างตัวใหม่ → ตั้ง cookie คู่ใหม่ → 200 `{ data: user }`

- **อ่าน role ใหม่จาก DB ทุกครั้งที่ refresh** (`include: { user: true }`) ไม่คัดลอกจาก access token เดิม → Admin เปลี่ยน role แล้วมีผลภายใน 15 นาที
- **revoke ตัวเก่าแบบมีเงื่อนไข** `updateMany({ where: { id, revokedAt: null } })` ถ้า 2 request ใช้ token เดียวกันพร้อมกัน PostgreSQL ล็อกแถวตอน UPDATE → request ที่สองรอจนตัวแรก commit แล้วเช็คเงื่อนไขใหม่ ได้ `count = 0` → มีแค่ตัวเดียวที่ชนะ (แนวเดียวกับ `transitionStatus`: `UPDATE ... WHERE id = ? AND status = <เดิม>`)
- **revoke ทุก token ต้องทำนอก transaction**: ถ้าทำใน transaction แล้ว throw ต่อ → rollback → การ revoke หายไปด้วย

### ปัญหาเปิดหลายแท็บ → grace period 10 วินาที
cookie ใช้ร่วมกันทุกแท็บ: แท็บ A กับ B refresh พร้อมกันด้วย token เดียวกัน → A สำเร็จ (token ถูก revoke) → B เจอ token ที่ revoke แล้ว → ถ้าไม่มี grace period ระบบจะคิดว่าโดนขโมยแล้ว logout ทุกเครื่อง
- ภายใน 10 วินาทีหลัง revoke → ตอบ 409 `REFRESH_CONFLICT` ไม่ revoke เพิ่ม และ**ไม่แตะ cookie** (ถ้า response ของ B ลบ cookie จะลบ token ใหม่ที่ A เพิ่งได้ → ผู้ใช้หลุดอยู่ดี) → FE ส่ง request เดิมซ้ำ (ตอนนั้นเบราว์เซอร์มี cookie ใหม่แล้ว)
- ไม่ออก token ใหม่ให้ในช่วง grace (คนร้ายที่ใช้ token เก่าช่วงนั้นได้แค่ 409) สิ่งที่เสียไปคือการตรวจจับการขโมยใน 10 วินาทีนั้นเท่านั้น
- Okta / Auth0 ใช้แนวคิดเดียวกัน ("grace period" / "reuse interval")
- ฝั่ง FE ควรทำ single-flight (หลาย request ในแท็บเดียวกันที่เจอ 401 รอ refresh ครั้งเดียวกัน)
- controller แยกกรณีจาก status: 401 → ลบ cookie, 409 → ไม่แตะ

### `POST /api/auth/logout`
- revoke refresh token ของเครื่องนี้ (ค้นด้วย hash) → ลบ cookie ทั้ง 2 ตัว → 204; เครื่องอื่นยัง login อยู่
- **ไม่ต้องมี access token ที่ใช้ได้**: access หมดอายุแล้วก็ต้อง logout ได้
- **idempotent**: ไม่มี cookie / token ไม่มีในระบบ / logout ซ้ำ → 204 เสมอ (ผลที่ต้องการคือ "ออกจากระบบแล้ว" ซึ่งเป็นจริงทุกกรณี)
- ลบ cookie ต้องใช้ `path` เดียวกับตอนตั้ง ไม่งั้นเบราว์เซอร์ไม่ลบ (`clearAuthCookies`)
- ข้อจำกัด: access token ที่ออกไปแล้วยังใช้ได้อีก ≤ 15 นาที (JWT ยกเลิกไม่ได้) — เป็นเหตุผลที่ต้องอายุสั้น
- กรณีขอบ: refresh ด้วย token ที่เพิ่ง logout ภายใน 10 วินาที → ได้ 409 `REFRESH_CONFLICT` (DB แยกไม่ออกว่า revoke เพราะ rotate หรือ logout) ไม่มีผลเสีย: FE ลองซ้ำ → cookie ถูกลบแล้ว → 401 → ไปหน้า login
- `expires_at` เก็บที่ server ด้วย ไม่พึ่ง `maxAge` ของ cookie ที่ client แก้เองได้
- **การลบข้อมูลเก่า** (ทำใน Step 5 พร้อมโครง cron): ลบเฉพาะแถวที่ `expires_at < now()` วันละครั้ง
  - **ไม่ลบแถวที่ revoke แล้วแต่ยังไม่หมดอายุ และไม่ลบตอน logout**: แถวพวกนี้คือหลักฐานของ reuse detection — ถ้าลบ คนร้ายเอา token เก่ามาใช้จะได้แค่ 401 เฉยๆ ระบบไม่รู้ว่าโดนขโมย; และไม่มี `family_id` จึงแยกไม่ได้ว่าแถว revoke ไหนเป็นของ session ที่ logout
  - ปริมาณ: refresh เกิดเฉพาะตอนใช้งานอยู่ (~32 แถว/วัน/เครื่อง ถ้าใช้ 8 ชม.) เก็บ ≤ 7 วัน → ~220 แถว/เครื่อง; 1,000 ผู้ใช้ ≈ 220,000 แถวขนาดเล็กที่ค้นผ่าน unique index — PostgreSQL รับได้สบาย

---

## 12. Middleware `auth` / `requireRole`
- `auth`: อ่าน cookie `access_token` → verify JWT → `req.user = { userId, role }`
  - **ไม่แตะ DB** (เชื่อข้อมูลใน JWT) = ข้อดีของ JWT: เร็ว ไม่ต้อง query ทุก request — แลกกับ role ที่อาจช้าไปได้ไม่เกินอายุ access token (15 นาที)
  - แยก error code: `TOKEN_EXPIRED` (FE ควร refresh แล้วลองใหม่) vs `INVALID_TOKEN` (ไปหน้า login) vs `UNAUTHORIZED` (ไม่มี token)
- `requireRole(...roles)`: role ไม่อยู่ในรายการ → **403** (login แล้วแต่ไม่มีสิทธิ์) ต่างจาก **401** (ยังไม่ได้ login / token ใช้ไม่ได้)
  - เช็คแค่ role — การเช็คความเป็นเจ้าของ (Customer ดูได้แค่ Event ตัวเอง) และคนรับผิดชอบ อยู่ใน service เพราะต้องโหลดข้อมูลก่อน
  - **เช็คที่ backend เสมอ** การซ่อนปุ่มใน UI ไม่ใช่การป้องกัน (ยิง API ตรงได้)
- controller อ่าน user ผ่าน `getAuthUser(req)` ซึ่ง throw ถ้า route ลืมใส่ `auth` → ได้ 500 ทันทีแทนที่จะทำงานแบบไม่รู้ว่าใครเรียก (หลักเดียวกับ `getValidated`) และไม่ต้องเช็ค `undefined` ทุก controller
- `GET /auth/me` อ่านจาก DB (ชื่อ/email/role ล่าสุด); บัญชีถูกลบหลังออก token → 401
- `req.user` ประกาศ type ใน `types/express.d.ts` (declaration merging เหมือน `req.validated`)

## 13. Rate limit
- กัน brute force / credential stuffing ที่ `/auth/login` และกันยิงจน server หนัก (argon2 กิน CPU/RAM ทุกครั้ง)
- `express-rate-limit` นับต่อ IP — **ตัวกลางหลวมๆ ครอบทุก endpoint + ตัวเฉพาะที่เข้มกว่าซ้อนบน endpoint ที่เสี่ยง** (request ถูกนับในทุกตัวที่ผ่าน ตัวที่เข้มสุดบล็อกก่อน):
  | endpoint | ขีดจำกัด | หมายเหตุ |
  |---|---|---|
  | ทุกอย่างใต้ `/api` | 300 / นาที | กันยิงรัว/scraping ทั่วไป; หลวมเพราะคนในออฟฟิศหลัง NAT ใช้ IP เดียวกัน; ยกเว้น `/health` (monitor ping บ่อย) |
  | login | 10 / 15 นาที | `skipSuccessfulRequests` → นับเฉพาะที่ไม่สำเร็จ (คน login/logout บ่อยไม่โดน) |
  | register | 5 / ชั่วโมง | นับทุกครั้ง กันสร้างบัญชีขยะ |
  | refresh | 60 / 15 นาที | ปกติ refresh ไม่บ่อย |
- limiter วาง**ก่อน** `validate` → request ที่ input ผิดก็ถูกนับ
- ตัวกลางวาง**หลัง `cors`** ใน `app.ts`: ถ้าตอบ 429 ก่อน cors ใส่ header ให้ เบราว์เซอร์จะบล็อก response → FE เห็นแค่ network error ไม่รู้ว่าเป็น 429; และวาง**ก่อน `express.json`** → request ที่ถูกบล็อกไม่ต้องเสียเวลา parse body
- ระบบจริงมักทำ rate limit กลางที่ชั้น infrastructure (Cloudflare, nginx, API gateway) ก่อนถึงแอป ซึ่งรับการยิงปริมาณมากได้ดีกว่า — โปรเจคนี้ deploy บน free tier ที่ไม่มีชั้นนั้นจึงทำในแอป
- เกิน → 429 `TOO_MANY_REQUESTS` รูปแบบ error เดียวกับที่อื่น + header `RateLimit`, `RateLimit-Policy`, `Retry-After` (มาตรฐาน IETF draft-8)
- ปิดตอน `NODE_ENV=test`
- **`trust proxy`**: บน Render ผู้ใช้ต่อผ่าน proxy → Express เห็น IP ของ proxy สำหรับทุกคน (rate limit จะนับรวมทั้งโลก) → `trust proxy = 1` ให้เชื่อ `X-Forwarded-For` จาก proxy ที่อยู่ติดกัน 1 ชั้น แล้ว `req.ip` = IP จริง
  - เปิดเฉพาะ production: ถ้าไม่มี proxy จริงแต่เปิดไว้ คนร้ายปลอม header `X-Forwarded-For` เปลี่ยน IP ทุก request แล้วข้าม rate limit ได้
  - ใช้ `1` ไม่ใช้ `true` (`true` เชื่อทุกชั้นและใช้ IP ซ้ายสุดซึ่งปลอมได้); จำนวนชั้นขึ้นกับผู้ให้บริการ (เช่น Cloudflare + Render = 2) → ตรวจ `req.ip` ตอน deploy
- ข้อจำกัด:
  - store อยู่ใน memory → ใช้ได้กับ server ตัวเดียว; หลาย instance ต้องใช้ store กลาง (Redis) ไม่งั้นแต่ละตัวนับแยกกัน และ restart แล้วตัวนับหาย
  - นับต่อ IP กันการเดารหัส**บัญชีเดียวจากหลาย IP** (botnet) ไม่ได้ → ระบบจริงนับต่อ email ร่วมด้วย หรือล็อกบัญชีชั่วคราว / ใช้ CAPTCHA
  - ผู้ใช้หลายคนหลัง NAT เดียวกัน (ออฟฟิศ) ใช้โควตาร่วมกัน

## 14. Cookie
| option | ทำไม |
|---|---|
| `httpOnly: true` | JS ในเบราว์เซอร์อ่านไม่ได้ → XSS ขโมย token ไม่ได้ |
| `secure` (production) | ส่งเฉพาะ HTTPS; dev ใช้ `http://localhost` จึงปิดไว้ (ไม่งั้นเบราว์เซอร์ไม่เก็บ cookie) |
| `sameSite: 'lax'` | ไม่ส่ง cookie ไปกับ POST/fetch ที่มาจากเว็บอื่น → กัน CSRF |
| `maxAge` | ตรงกับอายุ token (หน่วย **ms**) |
| `path` | refresh token จำกัดที่ `/api/auth` |

- FE ไม่แตะ token เลย: เบราว์เซอร์แนบ cookie ให้เอง (FE ต้องเรียกด้วย `credentials: "include"`)
- ตั้ง/ลบ cookie อยู่ใน `auth.cookies.ts` ใช้จาก controller เท่านั้น (เป็นเรื่อง HTTP ไม่ใช่ business logic)

---

# Frontend Notes (Next.js 16)

## 15. FE เรียก BE ผ่าน rewrites
- "site" ของ cookie = scheme + โดเมนหลัก (ไม่นับ port) → `localhost:3000` กับ `localhost:4000` เป็น site เดียวกัน แต่ `xxx.vercel.app` กับ `yyy.onrender.com` คนละ site → cookie `SameSite=Lax` ไม่ถูกส่งถ้าเรียก BE ตรง
- Next rewrites: เบราว์เซอร์เรียก `/api/...` ที่ origin ของ FE แล้ว Next ส่งต่อให้ Express → เห็น origin เดียว, cookie เป็น first-party, ไม่มี CORS preflight, บนเครื่องกับตอน deploy ทำงานเหมือนกัน (ต่างแค่ `BACKEND_URL`)
- บริษัทจริงมักใช้ subdomain (`app.x.com` + `api.x.com`) หรือ reverse proxy origin เดียว (`x.com/api`) — rewrites คือแบบหลัง
- แลกกับ: hop เพิ่ม 1 ชั้น และตอน deploy ต้องตั้ง `trust proxy` = 2

## 16. Cache Components, shell, Suspense
- **Suspense**: `<Suspense fallback={...}>` บอกว่าส่วนข้างในยังโหลดไม่เสร็จ ให้แสดง fallback ไปก่อน → หน้าขึ้นทันที ส่วนที่ช้าค่อย stream ตามมา
- **Shell**: ส่วนของหน้าที่อยู่นอก Suspense และไม่ขึ้นกับว่าใครเปิด (header, เมนู, skeleton) → Next render ไว้ตั้งแต่ตอน build ส่งได้ทันที; ส่วนใน Suspense คือ "รู" ที่เติมตอนมี request (Partial Prerendering)
- **cacheComponents**: เปลี่ยนจาก "static เป็นค่าเริ่มต้น + cache `fetch` ให้เอง (เดายาก)" เป็น "dynamic เป็นค่าเริ่มต้น + opt-in ด้วย `'use cache'`"
  - อ่าน `cookies()`/`headers()`/`searchParams` นอก Suspense = build error (ข้อมูลของแต่ละคนใส่ใน shell ที่ทุกคนใช้ร่วมกันไม่ได้)
  - navigation ใช้ React `<Activity>` ซ่อนหน้าเก่าแทนการทิ้ง → state เช่นฟอร์มที่พิมพ์ค้างยังอยู่เมื่อกลับมา
- `partialPrefetching`: `<Link>` prefetch แค่ shell ของหน้าปลายทาง → กดแล้วเห็น shell ทันที

## 17. ใครดึงข้อมูล (Hybrid) และใคร refresh token
- ข้อจำกัด: refresh cookie มี `path=/api/auth` → ตอน render หน้า `/my-events` บน server ไม่ได้รับ และ Server Component ตั้ง cookie ไม่ได้ → ถ้าดึงข้อมูลบน server แล้ว access token หมดอายุ จะ refresh ไม่ได้
- จึงใช้ **Hybrid**: Server Component ทำ shell, Client Component ดึงข้อมูลด้วย TanStack Query + `apiFetch`
- ทางเลือกที่ไม่เลือก: ย้าย refresh cookie เป็น `path=/` ให้ `proxy.ts` refresh → refresh token (อายุ 7 วัน) ถูกส่งไปกับทุก request ยิ่งส่งบ่อยยิ่งมีโอกาสหลุด (least exposure) และ mutation ต้องใช้ Server Actions ซึ่งซ้ำกับ Express
- แบ่งหน้าที่:
  | ตัว | หน้าที่ |
  |---|---|
  | `apiFetch` | ยิง HTTP, แปลง error เป็น `ApiError`, เจอ 401 `TOKEN_EXPIRED` → refresh แล้วยิงใหม่ |
  | TanStack Query | สถานะข้อมูลฝั่ง React: loading/error, cache, ไม่ยิงซ้ำ, โหลดใหม่หลัง mutation (`invalidateQueries`) — ไม่รู้ว่ามีการ refresh |
- token 2 ตัว: access token ส่งทุก request แต่อายุสั้น (15 นาที); refresh token อายุยาวแต่ส่งเฉพาะ `/api/auth/*`

## 18. `'use client'` / `'use server'` / `'use cache'`
| directive | ความหมาย | โปรเจคนี้ |
|---|---|---|
| (ไม่ใส่) | Server Component — render บน server ไม่ส่ง JS ของ component ไป browser | layout, page, ส่วนแสดงผลอย่างเดียว |
| `'use client'` | Client Component — ใช้ state, hook, event ได้ | ฟอร์ม, ตาราง (useQuery), ปุ่ม logout, providers |
| `'use server'` | **Server Action** (function ที่ browser เรียกให้ไปทำงานบน Next server) — ไม่ได้แปลว่า Server Component | ไม่ใช้ |
| `'use cache'` | cache ผลลัพธ์ของ function/component | แทบไม่ใช้ |
- ใส่ `'use client'` ให้ลึกที่สุด (ที่ใบของ tree) → ส่วนที่เหลือยังอยู่ใน shell และ JS ที่ส่งไป browser น้อยลง

## 19. โครงโฟลเดอร์ FE (แบ่งตามฟีเจอร์)
- `app/` มีแค่ routing; โค้ดของฟีเจอร์อยู่ที่ `features/<feature>/` (api, queries, schemas, types, components) — เหมือน backend ที่แบ่งตาม module
- route group `(auth)`, `(app)`: วงเล็บไม่ปรากฏใน URL ใช้แยก layout (หน้า login ไม่มีเมนู, หน้าที่ login แล้วมี header)
- ชั้น: page → component → queries → api → `lib/api.ts` → rewrites → Express (component ห้าม `fetch` ตรง)

## 20. `apiFetch` (`lib/api.ts`)
- ใช้ `fetch` ของ browser ไม่ใช้ axios/ky: ส่วนที่ยาก (refresh, code ของ backend) ต้องเขียนเองอยู่แล้ว ส่วน retry/cache เป็นงานของ TanStack Query → ไม่ต้องเพิ่ม dependency
  - axios ทำ refresh ด้วย **interceptor** (ดัก response ก่อนถึงผู้เรียก) ซึ่งก็คือ logic เดียวกับที่ `apiFetch` ทำ
- refresh เมื่อได้ 401 `UNAUTHORIZED` **หรือ** `TOKEN_EXPIRED`:
  - cookie `access_token` มี `maxAge` = อายุ token → พอครบ 15 นาที browser ลบ cookie ทิ้งเอง → request ไม่มี token → backend ตอบ `UNAUTHORIZED` (กรณีที่เจอบ่อยที่สุด)
  - `TOKEN_EXPIRED` เกิดเมื่อ cookie ยังถูกส่งแต่ JWT หมดอายุแล้ว (เช่น นาฬิกาเหลื่อมกันนิดหน่อย)
  - `INVALID_TOKEN` (token ถูกแก้) ไม่ refresh — ส่ง error ต่อไปเลย
- **single-flight**: เก็บ promise ของการ refresh ที่กำลังทำอยู่ไว้ในตัวแปรเดียว (`refreshing ??= ...`) → 4 request ได้ 401 พร้อมกัน = refresh 1 ครั้ง แล้วทั้ง 4 ยิงซ้ำ
  - ถ้าไม่ทำ: request ที่ 2 จะส่ง refresh token ที่ถูกหมุนไปแล้ว → reuse detection ของ backend มองว่าถูกขโมย → revoke ทุกเครื่อง
  - หลังจบ (`finally`) ล้างตัวแปร เพื่อให้รอบหน้า refresh ใหม่ได้
- ยิงซ้ำแค่ 1 ครั้ง ไม่วนลูป; refresh ไม่สำเร็จ → throw 401 ให้ผู้เรียก (AuthProvider) พาไปหน้า login
- refresh ได้ 409 `REFRESH_CONFLICT` = แท็บอื่นเพิ่ง refresh และได้ cookie ใหม่แล้ว (cookie ใช้ร่วมกันทุกแท็บ) → ถือว่าสำเร็จ
  - ข้อจำกัดที่ยอมรับ: ถ้า response ของแท็บอื่นยังมาไม่ถึง การยิงซ้ำอาจได้ 401 อีก → ผู้ใช้เห็น error ครั้งเดียว (เกิดยากมาก)
- `import 'client-only'`: ตัวแปร `refreshing` อยู่ระดับ module ถ้าถูก import บน server จะใช้ร่วมกันข้ามผู้ใช้ → ให้ build error ทันทีถ้ามี Server Component import
- AbortError (TanStack Query ยกเลิก request) ปล่อยผ่าน ไม่แปลงเป็น `ApiError` เพื่อให้ library รู้ว่าถูกยกเลิก ไม่ใช่ error
- backend ล่ม → Next proxy ตอบ 500 เป็นข้อความธรรมดา (ไม่ใช่ JSON) → `ApiError(500, 'UNEXPECTED_RESPONSE')`; network หลุด → `ApiError(0, 'NETWORK_ERROR')`

## 21. Next.js กับ AI agent
- เอกสารตรงรุ่นอยู่ใน `frontend/node_modules/next/dist/docs/` (ค้นด้วย `llms.txt`); `AGENTS.md` ถูก `next dev` สร้าง/อัปเดตเอง
- `next dev` มี MCP endpoint `/_next/mcp` → ต่อผ่าน `next-devtools-mcp` (ใน `.mcp.json`) ให้ agent อ่าน error ของ browser, log, route และ compile route ได้เอง
- Next skills (`next-dev-loop`, `next-performance` ฯลฯ) เหมาะกับงานเป็นขั้นตอน; งานวิจัยของ Vercel พบว่าเอกสารที่มากับแพ็กเกจให้ผลดีกว่า skill สำหรับความรู้ทั่วไป

## 22. shadcn/ui
- ไม่ใช่ library ที่ import จาก `node_modules`: CLI **copy โค้ด component มาไว้ที่ `src/components/ui/`** → เราเป็นเจ้าของโค้ด แก้ได้ทุกบรรทัด
- แพ็กเกจ npm ชื่อ `shadcn-ui` คือ CLI ชื่อเก่าที่ deprecated แล้ว ตัวปัจจุบันชื่อ `shadcn`
- dependency ที่ได้มาคือสิ่งที่โค้ดที่ copy มา import ใช้:
  | แพ็กเกจ | หน้าที่ |
  |---|---|
  | `@base-ui/react` | พฤติกรรมของ component (keyboard, focus, ARIA) ไม่มีสไตล์ — ทีมเดียวกับที่สร้าง Radix; shadcn 4 ใช้เป็นค่าเริ่มต้นแทน Radix |
  | `class-variance-authority` (cva) | แปลง prop (`variant`, `size`) เป็นชุด class แบบ type-safe |
  | `cn` | รวม class + ตัด class Tailwind ที่ชนกัน (แทน `clsx` + `tailwind-merge`) |
  | `lucide-react`, `tw-animate-css`, `shadcn` | ไอคอน, animation, ไฟล์ `shadcn/tailwind.css` |
- ทำไมต้องมี `cn`: CSS ตัดสินว่า class ไหนชนะจาก**ลำดับใน stylesheet** ไม่ใช่ลำดับใน `className` → `"px-2.5 px-6"` อาจได้ 2.5 ก็ได้ → `cn` ลบตัวที่ถูกทับทิ้ง ทำให้ `className` ที่ผู้เรียกส่งมาชนะเสมอ
- `Input` = ช่องกรอกอย่างเดียว; `Field` = กรอบของ 1 ข้อในฟอร์ม (label + control + description + error) ใช้กับ control ชนิดไหนก็ได้

## 23. ฟอร์ม (React Hook Form + Zod)
- `zodResolver(schema)`: validate ฝั่ง client ก่อนส่ง (UX) — backend validate ซ้ำเสมอ (ความปลอดภัย); schema ฝั่ง FE เขียนให้ตรงกับ backend (trim/lowercase email ก่อนเช็ค)
- `<Controller>` ส่ง `field` (value, onChange, ref) กับ `fieldState` (invalid, error) ให้ → ใส่ `data-invalid` ที่ `Field`, `aria-invalid` ที่ `Input` (screen reader รู้ว่าช่องนี้ผิด), ข้อความใน `FieldError` (`role="alert"`)
- `<form noValidate>`: ปิด popup validation ของ browser (เช่น `type="email"`) ให้ Zod แสดงข้อความแบบเดียวกันทุกช่อง
- error จาก server (`setServerErrors`):
  - 400 `VALIDATION_ERROR` → `details.fieldErrors` (`z.flattenError`) ไปแสดงใต้ช่องที่ชื่อตรงกัน
  - อื่นๆ (401 รหัสผิด, 429, 500, network) → `errors.root.server` แสดงเหนือปุ่ม; RHF ล้าง root error เองเมื่อ submit ครั้งถัดไป
  - 429 อ่าน `Retry-After` บอกผู้ใช้ว่ารอกี่นาที
- `autoComplete="email"` / `"current-password"`: ให้ password manager เติมได้ถูกช่อง (อย่าใส่ `off` ในหน้า login)
- login สำเร็จ → `router.replace` (ไม่ใช่ `push`) เพื่อไม่ให้กด Back แล้วกลับมาหน้า login

## 24. ป้องกันหน้าตาม role (proxy + AuthGate)
- กฎสิทธิ์อยู่ที่เดียว `features/auth/paths.ts` ใช้ทั้งใน proxy (server) และ AuthGate (client) — ทั้งสองเป็น **UX เท่านั้น** ความปลอดภัยจริงคือ `auth` + `requireRole` ใน Express
- **`proxy.ts`** (Next 16 เปลี่ยนชื่อจาก `middleware.ts`): รันบน server ก่อน render ทุกหน้า → redirect ได้ทันทีโดยไม่เห็นหน้าแวบ
  - **decode ไม่ verify** JWT: FE ไม่มี secret (และไม่ควรมี); token ปลอมเห็นได้แค่โครงหน้า ทุก API ยังถูก backend ปฏิเสธ (`INVALID_TOKEN`)
  - มองไม่เห็น refresh cookie (path `/api/auth` + matcher ไม่รวม `/api`) → ไม่มี access cookie ก็ปล่อยผ่านให้ client ตัดสิน
- **`AuthGate`** (client): `useMe()` เรียก `/me` ผ่าน `apiFetch` จึง refresh ได้ → role ไม่ตรง → `/403`; render ใหม่ทุกครั้งที่ `pathname` เปลี่ยน → เช็คทุกการเปลี่ยนหน้า
  - แยกเป็น component ไม่เขียนใน `layout.tsx`: logic ต้องเป็น client (hooks) แต่ layout ควรเป็น server, และ `usePathname` ต้องมี `<Suspense>` ครอบจาก layout
  - เอกสาร Next เตือนว่าการเช็คใน layout ฝั่ง server ไม่รันใหม่ตอนเปลี่ยนหน้า (Partial Rendering)
- **render `{children}` เสมอ**: cacheComponents (Next 16.3+) ตรวจ "instant navigation" ทุก segment ถ้า guard ซ่อน `{children}` ระหว่างรอ `/me` → error "segment was dropped from rendering"; ปลอดภัยเพราะข้อมูลทุกอย่างมาจาก API ที่เช็คสิทธิ์อยู่แล้ว
- แบ่งหน้าที่เรื่อง session ให้อ่านตามได้:
  | ส่วน | หน้าที่ |
  |---|---|
  | `apiFetch` | access token หมดอายุ → refresh แล้วยิงซ้ำ (ผู้ใช้ไม่เห็นอะไร) |
  | QueryClient (`providers.tsx`) | 401 จาก request อื่น (refresh ไม่สำเร็จแล้ว) → invalidate `me` ให้ตรวจ session ใหม่ |
  | `AuthGate` | **ที่เดียวที่ตัดสินว่าไปไหน**: `me` ได้ 401 → `/login?next=`; role ไม่ตรง → `/403`; error อื่น (เน็ตหลุด/5xx) → แถบ error + Try again |
  - ทำไม QueryClient ต้องแจ้ง: เปิดหน้าค้างไว้จน refresh token หมดอายุ → `GET /api/events` ได้ 401 แต่ `useMe` ยังมีข้อมูลเก่าใน cache จึงไม่รู้ตัว
  - ข้าม 401 ที่มาจาก query `me` เอง: invalidate `me` → โหลดใหม่ → 401 → invalidate อีก = วนไม่จบ
- logout และ session หมดอายุใช้ **full reload** (`window.location`) เพื่อล้าง cache และหน้าที่ `<Activity>` ซ่อนไว้ใน memory
- backend ล่ม: ไม่มีปุ่ม logout ให้กดเพราะ logout ต้องเรียก backend และ cookie เป็น `httpOnly` (JS ลบเองไม่ได้) → ทางเดียวคือ Try again

## 25. Open redirect (`safeNextPath`)
- `/login?next=...` ถ้าเชื่อค่า `next` ตรงๆ คนร้ายส่งลิงก์ `/login?next=//evil.com` → login ที่เว็บจริงแล้วถูกพาไปเว็บปลอม (phishing)
- `startsWith('/')` ไม่พอ: `//evil.com` (protocol-relative) และ `/\evil.com` (browser ถือ `\` เป็น `/`) ขึ้นต้นด้วย `/` ทั้งคู่
- วิธี: parse ด้วย `new URL(next, 'http://internal.invalid')` แล้ว**เช็คผลลัพธ์**: origin ต้องเท่ากับ base **และ** pathname ห้ามขึ้นต้นด้วย `//` (เพราะ `/..//evil.com` normalize แล้วได้ path `//evil.com`) — เจอจากการทดสอบจริง
  - `.invalid` เป็น TLD ที่สงวนไว้ (RFC 6761) ไม่มีวันมีจริง ใช้แค่ตอน parse ไม่มี request ไปไหน
- เพิ่มชั้น: path ต้อง `canAccess` กับ role และไม่ใช่หน้า guest (`/login`) ไม่งั้นไปหน้าหลัก

## 26. Enum ฝั่ง FE: object `as const` แทน TS `enum`
- ต้องมี**ค่าตอนรัน** (type หายหลัง compile) เพื่อใช้ใน `z.enum(UserRole)` และเทียบค่า
- `enum` ของ TS: string enum เป็น nominal type → `'CUSTOMER'` จาก JSON/URL ใช้แทนไม่ได้ต้อง cast และไม่ใช่ erasable syntax (Node type stripping / `erasableSyntaxOnly` รันไม่ได้)
- Prisma 7 ก็ generate แบบ object `as const` (`backend/src/generated/prisma/enums.ts`)
- โปรเจคนี้ตั้งชื่อค่ากับ type ต่างกัน: `UserRole` (ค่า) / `Role` (type)

## 27. หน้า Register และการอัปเดต cache หลัง mutation
- flow: `POST /auth/register` (backend **ไม่ตั้ง cookie**) → `login()` ต่อทันที → `setQueryData(me)` → hook `useRedirectWhenSignedIn` พาไปหน้าหลัก
  - register สำเร็จแต่ login พัง (เช่นโดน rate limit) → พาไป `/login` ให้ login เอง ไม่แสดงเป็น error ของ register เพราะบัญชีถูกสร้างแล้ว
- ช่อง "Confirm password" มีแค่ฝั่ง FE (`refine` + `path: ['confirmPassword']` ให้ error ไปอยู่ใต้ช่องนั้น) ไม่ส่งไป backend
- `autoComplete="new-password"`: บอก password manager ให้เสนอรหัสใหม่ (ต่างจาก `current-password` ในหน้า login)
- error ที่ไม่ใช่ 400 แต่เป็นของช่องใดช่องหนึ่ง (409 `EMAIL_TAKEN`) → `setServerErrors(form, error, { fieldForCode: { EMAIL_TAKEN: 'email' } })` แสดงใต้ช่อง email แทนเหนือปุ่ม
  - ⚠️ บอกว่า email นี้มีคนใช้แล้ว = เปิดให้เช็คได้ว่าใครมีบัญชี (account enumeration) — ยอมรับได้สำหรับหน้าสมัครทั่วไป และ rate limit ของ `/auth/*` ช่วยจำกัด; ระบบที่เข้มงวดจะส่งอีเมลยืนยันแทนการบอกตรงๆ
- **หลัง mutation อัปเดต UI ยังไง** (มักโดนถาม):
  | วิธี | ทำอะไร | ใช้เมื่อ |
  |---|---|---|
  | `setQueryData(key, data)` | ใส่ข้อมูลจาก response ลง cache ตรงๆ ไม่ยิงซ้ำ | response มีข้อมูลรูปเดียวกับ query ครบแล้ว (login คืน `User` แบบเดียวกับ `/me`) |
  | `invalidateQueries(key)` | ทำเครื่องหมายว่าเก่า → โหลดใหม่ | ง่ายและถูกต้องเสมอ ใช้เป็นหลัก (เช่นหลัง approve) |
  | optimistic update | `setQueryData` **ก่อน** server ตอบ แล้วย้อนกลับถ้าพัง | action ที่ต้องรู้สึกเร็วและพังยาก |
- logic "login อยู่แล้วให้ออกจากหน้านี้" ใช้ร่วมกันทั้ง login/register → แยกเป็น hook `useRedirectWhenSignedIn`

## 28. Unit test ฝั่ง FE (Vitest)
- **ทดสอบอะไร**: logic ที่พังแล้วเห็นยากด้วยมือ — `apiFetch` (refresh / single-flight), `safeNextPath` (open redirect), `setServerErrors`; ยังไม่ทดสอบ component (หน้าตาเปลี่ยนบ่อย ทดสอบด้วยมือ/E2E คุ้มกว่า)
- **Vitest** ไม่ใช่ Jest: ใช้ Vite แปลง TS/ESM ได้เลยไม่ต้องตั้ง Babel/ts-jest, API เหมือน Jest (`describe`/`it`/`expect`/`vi.fn`) และจะใช้ตัวเดียวกันฝั่ง backend
- **mock `fetch`**: `vi.stubGlobal('fetch', fetchMock)` แล้วกำหนด response ทีละครั้งด้วย `mockResolvedValueOnce` → เช็คลำดับ path ที่ถูกเรียก (`['/api/events', '/api/auth/refresh', '/api/events']`)
  - `mockReset()` ทุก `beforeEach`: ตั้งแต่ Vitest 3 `restoreMocks` ไม่ล้างประวัติของ `vi.fn()` แล้ว → ไม่ล้างเอง test ก่อนหน้าจะรั่วมาถึง test ถัดไป
- **ทดสอบ race condition (single-flight)**: ให้ response ของ refresh เป็น **deferred promise** (promise ที่ test สั่ง resolve เอง) → ยิง 4 request ที่ได้ 401 พร้อมกัน → รอให้ทุกตัวมารอ refresh ตัวเดียวกัน → resolve → นับว่า `/api/auth/refresh` ถูกเรียก**ครั้งเดียว**
  - คุมลำดับเองแทนการหวังว่า `setTimeout` จะมาถูกจังหวะ → ไม่ flaky (รันซ้ำ 30 รอบผ่านทุกรอบ)
- **test ต้องจับบั๊กได้จริง**: ลองทำโค้ดพังโดยตั้งใจ (mutation testing แบบทำมือ) — เปลี่ยน `??=` เป็น `=` → test single-flight พัง; ลบเช็ค `//` ใน `safeNextPath` → test `/..//evil.com` พัง; test ที่ไม่เคยพังอาจไม่ได้เช็คอะไรเลย
- `it.each` ใช้กับกรณีที่ต่างกันแค่ข้อมูล (role × path, URL โจมตีแต่ละแบบ) → เพิ่มกรณีใหม่ = เพิ่ม 1 แถว

## 29. Seed data
- **วันที่คำนวณจากวันนี้** (`daysFromNow(10)`) ไม่ใช่วันที่ตายตัว: seed ที่รันเดือนหน้าต้องยังสมเหตุสมผล (งาน APPROVED ต้องยังอยู่ในอนาคต, งาน OVERDUE ต้องเลยวันคืนแล้ว) แต่ field ยังใช้ชื่อคอลัมน์จริงและเป็น `Date` ให้อ่านเทียบกับ schema ได้ตรงๆ
- ประวัติสถานะมีเวลาตามเหตุการณ์จริง (PREPARING = `prepareStartAt`, DEPLOYED = `startAt`, ...) และไม่เกินเวลาปัจจุบัน — ข้อมูลตัวอย่างที่ขัดกันเองทำให้ debug หลงทาง
- ล้างแล้วใส่ใหม่ใน **transaction เดียว**: พังกลางทางก็ไม่เหลือข้อมูลครึ่งๆ; ลบลูกก่อนแม่เพราะ FK เป็น `Restrict`
- hash รหัสผ่าน**นอก** transaction: argon2 ช้าโดยตั้งใจ ไม่ควรถือ transaction ค้างไว้ระหว่างรอ; hash แยกทุกบัญชีให้มี salt ของตัวเอง
- ไม่รันเมื่อ `NODE_ENV=production` เพราะลบข้อมูลทั้งหมด
- อีเมล `@crowdsafe.test`: TLD `.test` สงวนไว้ (RFC 2606) ไม่มีวันเป็นอีเมลจริงของใคร
- วางไว้ที่ `src/db/seed.ts` ไม่ใช่ `prisma/seed.ts`: tsconfig ครอบแค่ `src/` → ได้ typecheck + lint และถูก build เป็น `dist/db/seed.js` (ตอน deploy รันด้วย `node` ได้ไม่ต้องมี tsx)
- ข้อมูลตั้งใจไว้ให้ทดสอบกฎ: CCTV Kit ถูกจอง 3 + 4 = 7 แต่ช่วงไม่ทับกัน → peak 4; PPE Camera ถูกงาน OVERDUE ถือไว้ → ยังนับว่าจอง

## 30. คำนวณของที่ถูกจอง (`reservations.ts`)
- **ช่วงแบบ half-open `[start, end)`**: งานที่คืนของตอน t กับงานที่รับของตอน t ไม่ทับกัน (ส่งต่อของกันได้) → `a.start < b.end && a.end > b.start`
- **`reservationRange`**: ช่วงที่งานถือของ = `prepareStartAt → returnDueAt`; ถ้าเลย `returnDueAt` แล้ว (ของยังไม่คืน เพราะงานที่คืนแล้วไม่อยู่ใน `RESERVING_STATUSES`) → end = `Infinity` จนกว่าจะกด RETURNED
- **`peakReserved` (sweep line)**: แปลงการจองแต่ละอันเป็นจุดเปลี่ยน `+quantity` ตอนเริ่ม / `−quantity` (delta) ตอนจบ → เรียงตามเวลา → กวาดบวกสะสม → ค่าสูงสุดคือจำนวนที่ใช้พร้อมกันมากที่สุด
  - เวลาเท่ากันให้ "คืน" (delta ติดลบ) มาก่อน "รับ" ไม่งั้นงานที่ส่งต่อของกันจะถูกนับซ้อน
  - ช่วงที่จบที่ ∞ ไม่มีจุด `−` → ถูกนับค้างตลอด และไม่ต้องเอา `Infinity − Infinity` (= `NaN`) ไปเรียง
  - O(n log n) จากการเรียง — โจทย์เดียวกับ "Meeting Rooms II"
  - ใช้ได้ 2 ที่: ลด stock (`window = [ตอนนี้, ∞)`, stock ใหม่ ≥ peak) และ approve (`window = ช่วงของงานที่ขอ`, peak + ที่ขอ ≤ stock)
- เวลาภายใน domain เป็น epoch ms (number) ไม่ใช่ `Date` เพราะต้องแทน "ไม่มีวันจบ" ด้วย `Infinity` และเทียบ/เรียงด้วยการลบได้ตรงๆ (`date1 === date2` เทียบ object ไม่ใช่เวลา)
- **ออกแบบให้เรียกผิดไม่ได้**: export แค่ `peakReserved(items, window, now)` ที่รับ `Date` ในชื่อเดียวกับคอลัมน์ แล้วกรองสถานะ + ใช้กฎ ∞ + แปลงเป็นตัวเลขข้างในเอง ส่วน `overlaps` / `reservationRange` / `sweepPeak` เป็นฟังก์ชันภายใน → service จะลืมเรียก `reservationRange` หรือลืมกรอง CANCELLED ไม่ได้ (เดิมรับ `{start, end}` เป็นตัวเลข ใครส่งอะไรมาก็ได้ และ test ก็ยังผ่าน)
  - test เรียกผ่าน public function เท่านั้น = ทดสอบเส้นทางเดียวกับที่ service ใช้จริง; helper `item(1, 10, 2)` แปลงเลขวันเป็น `Date` ให้ยังอ่านเป็น timeline ได้
- `Math.max(r.start, window.start)` / `Math.min(r.end, window.end)` = ตัดการจองให้เหลือเฉพาะส่วนที่ทับ window (intersection) → อ่านแล้วเห็นชัดว่า "นับเฉพาะใน window"
- (ดูข้อ 31 สำหรับการใช้งานจริงใน `GET /products/:id`)
- ผล mutation testing แบบทำมือ: กลับลำดับคืน/รับ → test พัง, ไม่ใช้ ∞ → test พัง, ลืมกรองสถานะ → test พัง, window ไม่มีวันจบกลายเป็น 0 → test พัง, **ลบการตัดหัว → test ยังผ่าน** ซึ่งไม่ใช่ test ขาด แต่เป็น *equivalent mutant* (โค้ดเปลี่ยนแต่ผลเท่าเดิมทุกกรณี): การจองที่ผ่าน `overlaps` ยังถือของอยู่ตอนต้น window ทุกตัว → จำนวนก่อน window ไม่มีทางเกินจำนวนตอนต้น window; เก็บการตัดไว้เพื่อให้อ่านเข้าใจง่าย ไม่ใช่เพราะจำเป็นต่อความถูกต้อง

## 31. อ่านรายการสินค้า (`GET /products`, `GET /products/:id`)
- **Offset pagination**: `page` นับจาก 1 (ตรงกับที่ผู้ใช้เห็น) แต่ `skip` นับแถวจาก 0 → `skip = (page − 1) × pageSize` → SQL `LIMIT pageSize OFFSET skip`; หน้าที่เกินจำนวนได้ `data: []` ไม่ใช่ error
  - `pageSize` สูงสุด 100: กันไม่ให้ request เดียวดึงทั้งตาราง
  - `orderBy` ต้องมี `id` ปิดท้าย: สินค้าชื่อซ้ำกันจะเรียงไม่แน่นอน → ข้ามหน้าแล้วซ้ำหรือหาย
  - `findMany` กับ `count` ยิงพร้อมกันด้วย `Promise.all` (ไม่ใช่ transaction) — มีโอกาสที่ total คลาดถ้ามีคนเพิ่มสินค้าระหว่างนั้น ยอมรับได้สำหรับหน้า list
- `includeInactive=true` จาก role อื่น → **403** ไม่เงียบเฉย: ผู้เรียกรู้ตัวทันทีว่าขอสิ่งที่ไม่มีสิทธิ์ (debug ง่ายกว่าได้ผลลัพธ์ที่ไม่ตรงกับที่ขอ)
- `z.stringbool()` (Zod 4): แปลง query string `"true"/"false"/"1"/"0"` เป็น boolean — query string เป็น string เสมอ `z.boolean()` ใช้ไม่ได้ และ `z.coerce.boolean()` แปลง `"false"` เป็น `true` (string ไม่ว่าง = truthy) ← กับดัก
- **`reservedPeak`** ในหน้ารายละเอียด = `peakReserved(งานที่ใช้สินค้านี้, { from: now, to: null }, now)` = stock ต่ำสุดที่ Admin ตั้งได้ → UI บอกล่วงหน้าแทนที่จะให้ลองแล้วเจอ 409
  - ส่งงานทุกสถานะในรายการ (SUBMITTED–OVERDUE) เข้าไปได้เลย เพราะ `peakReserved` กรองสถานะเอง (ผลของการออกแบบในข้อ 30)
- **DTO แบนข้อมูลที่ join มา**: Prisma คืน `{ quantity, event: { … } }` → `toProductEventDto` แปลงเป็น `{ id, name, status, …, quantity }` และเลือก field เอง → ถ้าใครเปลี่ยน query เป็น `include: { event: true }` คอลัมน์อย่าง `budget`, `customerId` ก็ไม่หลุดออกไป

## 32. แก้ไข / ลบสินค้า และ row lock (`SELECT ... FOR UPDATE`)
- **ปัญหาที่ lock แก้**: Admin ลด stock CCTV เป็น 4 ขณะที่ Staff approve งานที่ใช้ 3 ชิ้นพร้อมกัน — ทั้งคู่อ่านข้อมูลก่อนอีกฝั่งเขียน → ต่างคนต่างผ่านการเช็ค → จองเกิน (race condition แบบ check-then-act)
- **วิธี**: ใน transaction ให้ `SELECT id FROM products WHERE id = $1 FOR UPDATE` ก่อนอ่านข้อมูลการจอง → อีก transaction ที่ล็อกแถวเดียวกัน (approve ใน Step 5) ต้อง**รอ**จนฝั่งแรก commit แล้วค่อยเช็คด้วยข้อมูลล่าสุด
  - ทดสอบจริง: เปิด psql ล็อกแถวไว้ 3 วินาที แล้วยิง PATCH → PATCH ค้างรอจน ~3.2 วินาทีแล้วค่อยสำเร็จ (ปกติ 0.01 วินาที)
  - Prisma ไม่มี API สำหรับ `FOR UPDATE` → ใช้ `$queryRaw` แบบ tagged template (ค่าถูกส่งเป็น parameter ไม่ใช่ต่อ string → ไม่โดน SQL injection) และ cast `::uuid` เอง
  - ล็อกแถว Product (ไม่ใช่แถว Event): จุดที่ทุกฝั่งแย่งกันคือ "stock ของสินค้านี้" ทุกการเปลี่ยนแปลงที่กระทบ stock จึงต้องล็อกแถวเดียวกัน
- **เช็ค peak ทุกครั้งที่ส่ง `totalStock`** ไม่ใช่เฉพาะตอนลด: จะรู้ว่า "ลด" ต้องอ่านค่าเดิมซึ่งต้องล็อกอยู่ดี → เช็คทุกครั้งง่ายกว่าและผลเหมือนกัน; ส่วน PATCH ที่ไม่มี `totalStock` (ชื่อ, ราคา, รูป, กู้คืน) ไม่กระทบการจอง → ไม่ล็อก
- **`isActive` ใน PATCH รับแค่ `true`** (`z.literal(true)`): ถ้ารับ `false` จะเป็นทางลัดปิดสินค้าโดยข้ามการเช็ค "มีงานใช้อยู่" ของ DELETE → ช่องโหว่ทางธุรกิจ (business logic bypass)
- **DELETE แบบ idempotent**: ลบสินค้าที่ปิดไปแล้วได้ 204 เหมือนเดิม — client ยิงซ้ำ (เช่น retry ตอนเน็ตหลุด) ไม่เจอ error แปลกๆ
- **body เป็น JSON → ไม่ใช้ `z.coerce`**: `"totalStock": "5"` ได้ 400 บอกชนิดผิด แทนที่จะเดาให้ (ต่างจาก query string ที่เป็น string เสมอ)
- `imageUrl` รับแค่ `https://` (`z.url({ protocol: /^https$/ })`): กัน `javascript:` / `data:` และ mixed content
- 404 ตอน PATCH ไม่มี `totalStock` มาจาก Prisma P2025 (ข้อความกลาง "Resource not found") ส่วนทางที่ล็อกจะได้ "Product not found" — ยอมรับได้ เพราะ code (`NOT_FOUND`) ตรงกัน

## 33. หน้ารายการสินค้า (`/admin/products`)
- **URL เป็นแหล่งความจริงของ filter** (`?page=2&q=drone&includeInactive=true`) แทน `useState`: กด Back ได้, refresh แล้วอยู่หน้าเดิม, ส่งลิงก์ให้คนอื่นเห็นผลเดียวกัน
  - เปลี่ยนค่าค้นหา / toggle → `router.push` และกลับไปหน้า 1 (หน้า 2 ของผลค้นหาเดิมอาจไม่มีแล้ว); ปุ่ม Previous/Next เป็น `<Link>` (prefetch ได้, คลิกขวาเปิดแท็บใหม่ได้)
  - ค่าใน URL แก้มือได้ → `readFilters` ต้อง parse อย่างระวัง (`page=abc` / `page=-1` → 1)
  - ช่องค้นหาเป็น uncontrolled (`defaultValue`) + `key={q}` → เมื่อ URL เปลี่ยน (กด Back) React สร้างช่องใหม่ด้วยค่าจาก URL
- **`useSearchParams` + cacheComponents**: ต้องอยู่ใน `<Suspense>` → page (Server Component) แสดงหัวข้อ + ปุ่ม Add เป็น static shell ทันที ส่วนตารางมี skeleton เป็น fallback (build แล้วหน้ายังเป็น ○ static)
- **`placeholderData: keepPreviousData`**: เปลี่ยนหน้าแล้วยังแสดงหน้าเดิม (จางลง `isPlaceholderData`) จนข้อมูลใหม่มา แทนการกระพริบเป็น skeleton ทุกครั้ง
- **query key แบบลำดับชั้น**: `['products']` → `['products','list']` → `['products','list',{page,q,…}]` — params อยู่ใน key → แต่ละหน้า/คำค้นถูก cache แยก; หลังแก้ไขสินค้า invalidate `['products']` ทีเดียวโดนทุกอัน (TanStack เทียบ key แบบ prefix)
- `Intl.NumberFormat` / `DateTimeFormat` สร้างครั้งเดียวที่ระดับ module (สร้างใหม่ทุก render แพง) และระบุ `timeZone: 'Asia/Bangkok'` เสมอ — ไม่งั้นผู้ใช้ที่เครื่องตั้ง timezone อื่นจะเห็นวันผิด (test ตรวจกรณี 20:00 UTC = วันถัดไปในไทย)
- `<img referrerPolicy="no-referrer">`: ไม่ส่ง URL หน้า admin ไปให้เว็บที่โฮสต์รูป
- `<th>` (`TableHead`) ไม่ใช่ `<td>` ตัวหนา: screen reader อ่านหัวคอลัมน์ให้ทุกช่อง

## 34. ฟอร์มสินค้า (`/admin/products/new`, `/admin/products/[id]/edit`)
- **ค่าในฟอร์มเป็น string ทั้งหมด แล้ว Zod `transform` ตอน submit**: `<input>` คืน string เสมอ (แม้ `type="number"`) → schema มี 2 ฝั่ง: *input* (`z.input` = สิ่งที่ผู้ใช้พิมพ์ `"5"`, `""`) กับ *output* (`z.output` = body ของ API `5`, `null`) — RHF + `zodResolver` รู้จักทั้งคู่ `onSubmit` จึงได้ค่าที่แปลงแล้ว
  - ช่องรูปว่าง → `null` (= ไม่มีรูป / ลบรูปเดิมตอนแก้ไข)
  - `min(1, { abort: true })`: Zod 4 รันทุก check ต่อแม้ check ก่อนหน้าพัง → `""` จะได้ทั้ง "required" และ "ไม่ใช่ตัวเลข"; `abort` ให้หยุดที่ข้อแรก
- **PATCH ส่งเฉพาะช่องที่แก้ (`dirtyFields` → `pickChanged`)** แทนการส่งทั้งฟอร์ม
  - กัน **lost update**: Admin A กับ B เปิดหน้าแก้ไขพร้อมกัน A แก้ราคา B แก้ชื่อ — ถ้าส่งทุกช่อง B (กดทีหลัง) จะเขียนราคาเก่าทับของ A โดยไม่รู้ตัว
  - backend ล็อกแถว + เช็ค peak เฉพาะเมื่อมี `totalStock` → แก้แค่ชื่อไม่ต้องล็อก
  - ยังไม่กันกรณีแก้**ช่องเดียวกัน**พร้อมกัน (คนหลังชนะ) — ถ้าต้องกันจริงใช้ optimistic locking: ส่ง `updatedAt`/`version` ที่อ่านมา แล้ว `UPDATE ... WHERE id = ? AND version = ?` ถ้าไม่โดนแถวไหน → 409 (หลักเดียวกับการเปลี่ยนสถานะ Event)
  - ปุ่ม Save ปิดไว้จนกว่าจะมีการแก้ (`isDirty`) และปิดต่อหลังสำเร็จ (`isSubmitSuccessful`) ระหว่างเปลี่ยนหน้า → กดซ้ำไม่ได้
- **ค่าเริ่มต้นของฟอร์มอ่านครั้งเดียว**: TanStack Query refetch เบื้องหลัง (เช่นสลับแท็บกลับมา) ไม่ทำให้ฟอร์ม reset ทับสิ่งที่กำลังพิมพ์
- **409 `STOCK_BELOW_RESERVED` แสดงใต้ช่อง stock** (`fieldForCode`) และบอก peak ไว้ล่วงหน้าใต้ช่อง — แต่ backend ยังเป็นคนตัดสิน (peak อาจเปลี่ยนหลังเปิดหน้า)
- **`params` ใน Next 16 + cacheComponents**: ไม่มี `generateStaticParams` → `params` เป็นข้อมูลตอน runtime ต้องอ่านใน `<Suspense>`: `{params.then(({ id }) => <EditProduct id={id} />)}` → หัวข้อยังอยู่ใน static shell (build ขึ้น ◐ Partial Prerender)
- **`encodeURIComponent(id)` ก่อนต่อ path**: id มาจาก URL ที่ผู้ใช้แก้ได้ — `/admin/products/..%2Fauth%2Fme/edit` ได้ id = `../auth/me` → ถ้าต่อตรงๆ จะกลายเป็น `fetch('/api/products/../auth/me')` ซึ่ง browser normalize เป็น `/api/auth/me` (client-side path traversal); encode แล้วเป็น segment เดียว → backend ตอบ 400 (ไม่ใช่ UUID)
- `notFound()` ของ Next ใช้ได้ใน Server Component / Route Handler (เอกสารไม่ระบุ Client Component) → หน้า edit ที่ดึงข้อมูลฝั่ง browser แสดง "Product not found" เองเมื่อได้ 404/400
- toast: `toast.add({ type: 'success', title })` จาก `components/ui/toast` (Base UI) — `<Toaster>` ครอบแอปใน `providers.tsx`
- **บั๊กที่เจอ: แก้ไขครั้งที่ 2 แล้วปุ่ม Save กดไม่ได้** — cacheComponents ไม่ unmount หน้าที่ออกไป แต่ซ่อนด้วย React `<Activity>` (เก็บไว้สูงสุด 3 route) → state ทั้งหมดยังอยู่ (`docs/app/guides/preserving-ui-state.md`)
  - หลัง Save: RHF ตั้ง `isSubmitSuccessful = true` (ใช้ปิดปุ่มกันกดซ้ำ) → `router.push` → กลับเข้าหน้าเดิมเจอฟอร์มตัวเดิมที่ยัง "ส่งสำเร็จแล้ว" → ปุ่มปิดตลอด; หน้า Add ก็ค้างค่าเก่าเหมือนกัน
  - บั๊กแฝง: `defaultValues` ยังเป็นค่าก่อนแก้ครั้งแรก → รอบสอง `dirtyFields` นับช่องที่ save ไปแล้วว่า dirty ด้วย
  - แก้: หลัง save สำเร็จ `setResetWhenHidden(ค่าที่ควรเป็น)` แล้ว cleanup ของ `useLayoutEffect` (รันตอน Activity ซ่อนหน้า) เรียก `form.reset(...)` — แก้ไข = ค่าที่เพิ่ง save (baseline ใหม่ของ `dirtyFields`), สร้าง = ฟอร์มว่าง
  - reset **ตอนซ่อน** ไม่ใช่ทันที: ปุ่มยังปิดระหว่างเปลี่ยนหน้า; reset **เฉพาะหลัง save สำเร็จ**: ออกจากหน้ากลางคันแล้วกลับมา draft ยังอยู่ (ข้อดีของ Activity)
  - ใช้ state ไม่ใช้ ref: lint ของ React Compiler (`react-hooks/refs`) ไม่ยอมให้ส่ง function ที่เขียน ref เข้า `form.handleSubmit(...)` ตอน render
  - ทดสอบ: ไม่มี unit test (ต้อง render + navigation จริง) → ตรวจด้วยมือในเบราว์เซอร์

## 35. หน้ารายละเอียดสินค้า, ลบ / กู้คืน (`/admin/products/[id]`)
- **ปุ่ม Delete ปิดไว้ถ้ามีงานใช้อยู่ — แต่เป็นแค่ hint**: ข้อมูลบนหน้าอาจเก่า (ลูกค้า submit งานหลังเราเปิดหน้า) → backend เช็คซ้ำใน transaction + row lock เสมอ และ FE รับ 409 `PRODUCT_IN_USE` เป็น toast (กฎเดียวกับ "ซ่อนปุ่มใน UI ไม่ใช่การป้องกัน")
- **dialog ยืนยันเฉพาะ action ที่กระทบคนอื่น**: Delete มี dialog (สินค้าหายจากหน้าสร้างงานของลูกค้า); Restore ไม่มี (ไม่เสียหาย ย้อนกลับได้ด้วยการลบอีกครั้ง) — confirm ทุกปุ่มทำให้ผู้ใช้กดผ่านโดยไม่อ่าน
- **dialog ค้างไว้ระหว่าง request** (`open` เป็น controlled state, ปิดใน `onSettled`, ห้ามปิดตอน `isPending`): ผลลัพธ์ (toast) ผูกกับการกดครั้งนั้นชัดเจน และกดซ้ำไม่ได้; `AlertDialogAction` ของ shadcn เป็นแค่ `Button` ไม่ปิด dialog เอง จึงคุมได้
- **toast vs error ใต้ช่อง**: action ที่ไม่มีฟอร์ม (ลบ, กู้คืน) → toast; error ที่ผูกกับช่องในฟอร์ม → `setServerErrors`
- **`mutate(vars, { onSuccess, onError })` ราย call** แทนใส่ใน `useMutation`: ข้อความ toast ขึ้นกับหน้าจอที่กด ส่วนสิ่งที่ต้องเกิดทุกครั้ง (invalidate) อยู่ใน `queries.ts`
- **`Record<EventStatusValue, …>` ใน `EventStatusBadge`**: ต้องมีครบทุกสถานะ — ถ้าเพิ่มสถานะใหม่แล้วลืมใส่ label, typecheck พังทันที (exhaustiveness check) ดีกว่า `switch` ที่มี `default`
- **ตารางงานบนหน้าสินค้าแสดงงาน SUBMITTED ถึง OVERDUE** (ที่ทำให้ลบไม่ได้) แต่ peak นับเฉพาะ APPROVED ขึ้นไป → ตัวอย่าง seed: CCTV Kit มีงาน 3 + 4 ชิ้น (รวม 7) แต่ช่วงไม่ทับกัน → peak = 4
- หลังบันทึกฟอร์ม → ไปหน้ารายละเอียด (`saved.id` จาก response ของ POST/PATCH) แทนหน้ารายการ: ผู้ใช้เห็นผลของสิ่งที่เพิ่งทำทันที
- `ProductPatch = Partial<ProductInput> & { isActive?: true }`: `Partial` ทำทุกช่องเป็น optional (PATCH ส่งบางช่อง), `&` รวม type, `true` (literal type) ตรงกับ `z.literal(true)` ฝั่ง backend

## 36. State machine ของ Event (`domain/status-machine.ts`)
- **ตารางกฎตัวเดียว** (`RULES`): แต่ละ action บอก `from` (สถานะที่เริ่มได้), `to` (สถานะใหม่ — ไม่มี = แก้ข้อมูลโดยไม่เปลี่ยนสถานะ เช่น EDIT, DELETE), `who` (เจ้าของ / Staff ที่หยิบงานได้ / คนรับผิดชอบ / Admin / SYSTEM) และ `notBefore` (เงื่อนไขเวลา)
  - ข้อดีเทียบกับ `if/switch` กระจายใน service: อ่านกฎทั้งระบบได้ในหน้าเดียว, `Record<EventAction, Rule>` บังคับให้ทุก action มีกฎ (เพิ่ม action ใหม่แล้วลืม → typecheck พัง)
- **`allowedActions` กับ `checkAction` ใช้กฎชุดเดียวกัน**: ปุ่มที่ FE แสดงจึงไม่มีทางไม่ตรงกับที่ backend ยอมให้ทำจริง (ถ้าเขียนกฎ 2 ที่ วันหนึ่งจะแก้ที่เดียวแล้วลืมอีกที่)
- **คืนเหตุผลแทน throw**: domain ไม่รู้จัก HTTP → คืน `FORBIDDEN` / `WRONG_STATUS` / `TOO_EARLY` แล้ว service แปลงเป็น 403 / 409 / 409 — domain จึงทดสอบได้โดยไม่ต้องมี Express
- **เช็ค who ก่อน status**: คนที่ไม่มีสิทธิ์ได้ 403 เสมอไม่ว่างานอยู่สถานะไหน (ถ้าเช็คสถานะก่อน คนนอกจะได้ 409 สลับกับ 403 ตามสถานะ = รั่วข้อมูลว่างานอยู่สถานะไหน)
- **role ต้องตรงด้วย ไม่ใช่แค่ id**: ถ้าวันหนึ่ง Staff ถูกปรับเป็น Customer ขณะยังเป็นคนรับผิดชอบ ต้องทำ action ต่อไม่ได้ — mutation test เจอว่า test ยังไม่ครอบกรณีนี้ จึงเพิ่ม test "role เปลี่ยน"
- **เงื่อนไขเวลา**: PREPARE ได้เมื่อถึง `prepareStartAt` (ก่อนหน้านั้นช่วงจองยังไม่เริ่ม ของอาจยังอยู่กับงานก่อนหน้า); MARK_OVERDUE ได้เมื่อเลย `returnDueAt` — `now` เป็นพารามิเตอร์ (ไม่เรียก `new Date()` ข้างใน) จึงทดสอบเวลาได้แน่นอน
- **SYSTEM (cron)** เป็น actor แบบหนึ่ง ทำได้แค่ AWAIT_RETURN / MARK_OVERDUE → cron กับปุ่ม manual ผ่านกฎเดียวกัน
- **Mutation testing ด้วยมือ**: แก้โค้ดให้ผิดทีละจุด (10 จุด) แล้วรัน test — ถ้า test ยังผ่าน (mutant รอด) แปลว่า test ไม่ครอบพฤติกรรมนั้น; รอบแรกรอด 2 ตัว (ตัด role check) → เพิ่ม test แล้วตายหมด

## 37. วันที่ของงาน (`domain/schedule.ts`)
- `planSchedule`: `prepareStartAt = startAt − prepDays`, `returnDueAt = endAt + 5 วัน`
- `reschedule` (ลูกค้าแก้วันที่): `returnDueAt` เลื่อนตาม `endAt` ด้วยระยะเท่ากัน แทนการ reset เป็น `endAt + 5` → ถ้า Staff เคยขยายวันคืนให้ จำนวนวันที่ขยายไม่หาย
- `prepDaysOf`: คำนวณจำนวนวันเตรียมกลับจากคอลัมน์ที่เก็บ (ไม่เก็บ `prepDays` ซ้ำ — single source of truth)
- 1 วัน = 24 ชม. คงที่: ใช้ได้เพราะประเทศไทยไม่มี daylight saving time (ประเทศที่มี DST บางวันยาว 23/25 ชม. → ต้องใช้ไลบรารีวันที่ที่รู้จัก timezone)

## 38. ของว่างสำหรับฟอร์ม (`GET /products/availability`)
- **รับวันเวลาของงาน (`startAt`, `endAt`, `prepDays`) ไม่ใช่ `from`/`to`**: ช่วงจองคือ `startAt − prepDays` → `endAt + 5 วัน` — ถ้าให้ FE คำนวณเอง กฎ "+5 วัน" จะอยู่ 2 ที่; backend คำนวณด้วย `planSchedule` ตัวเดียวกับตอนบันทึก แล้วส่งช่วงที่ใช้กลับใน `meta` ให้ฟอร์มแสดง
- **query ใน SQL กรองแค่ "เริ่มก่อนช่วงจบ"** (`prepareStartAt < to`) ไม่กรองฝั่งวันคืน: ของที่เลย `returnDueAt` แต่ยังไม่คืนถือว่ายังถืออยู่ (∞) → ถ้ากรอง `returnDueAt > from` ใน SQL จะตัดงาน OVERDUE ทิ้งผิดๆ; ให้ `peakReserved` ใช้กฎเองที่เดียว (ตัวอย่าง: PPE Camera ว่าง 2 แม้ช่วงเดือนหน้า เพราะงาน OVERDUE ยังถือ 4 ชิ้น)
- **2 query คู่ขนาน (`Promise.all`) แล้วจัดกลุ่มใน JS** (`Map.groupBy`) แทน query ต่อสินค้า → ไม่เป็น N+1 query (สินค้า 20 ตัว = 2 query ไม่ใช่ 21)
- **`available` ไม่ติดลบ** (`Math.max(0, …)`): peak เกิน stock ได้จริงเมื่อของคืนช้าไปทับงานที่ approve ไว้หลังวันคืนเดิม — ฟอร์มแสดง 0 ส่วนปัญหาจริงให้ Staff จัดการ
- **`prepDays` ไม่ใช้ `z.coerce.number()`**: `Number('') === 0` → `?prepDays=` จะกลายเป็น 0 วันเงียบๆ; ใช้ regex ตัวเลขแล้วค่อยแปลง → ได้ 400
- **บังคับ timezone ในวันเวลา** (`z.iso.datetime({ offset: true })`): `2026-12-20T09:00:00` ไม่มี timezone → server ตีความเป็นเวลาของเครื่อง server (คลาดได้ 7 ชม.) → ปฏิเสธดีกว่าเดา
- route ตายตัว `/availability` ต้องประกาศก่อน `/:id` ไม่งั้น `/:id` จับไปแล้วตอบ 400 "ไม่ใช่ UUID"

## 39. อ่าน Event (`GET /events`, `GET /events/:id`)
- **scope อยู่ใน `where` ของ query เสมอ** (`visibleTo(user)`): Customer → `customerId = ตัวเอง`, Staff/Admin → ทุกงานยกเว้น DRAFT — ไม่ได้ดึงมาก่อนแล้วค่อยเช็คทีหลัง จึงลืมเช็คไม่ได้และใช้ร่วมกันทั้ง list กับ detail
- **นอก scope ตอบ 404 ไม่ใช่ 403**: 403 = "มีอยู่แต่คุณไม่มีสิทธิ์" ซึ่งบอกใบ้ว่า id นี้มีจริง → กันการไล่เดา id ของคนอื่น (IDOR) — UUID เดายากอยู่แล้วแต่ไม่ใช่ตัวป้องกันหลัก
- **ราคาเป็นกฎธุรกิจ → อยู่ใน service (`priceItems`)**: DRAFT ใช้ชื่อ/ราคาปัจจุบันของสินค้า, ตั้งแต่ submit ใช้ snapshot ใน `event_product_items` → Admin ขึ้นราคาแล้ว DRAFT เปลี่ยนตาม แต่งานที่ส่งแล้วไม่เปลี่ยน (ทดสอบจริง: ราคา 1,800 → 2,500 → DRAFT 30,000 → 37,000, SUBMITTED คงเดิม)
- **เงินคำนวณด้วย `Decimal`** (`unitPrice.mul(quantity)`, `sum.add(...)`) ไม่แปลงเป็น number — ส่งออกเป็น string `toFixed(2)` ใน DTO
- **`productActive`** ติดไปกับแต่ละรายการ: สินค้าที่ถูกลบหลังจากใส่ใน DRAFT → FE แสดงคำเตือน และ submit จะถูกปฏิเสธ (BE-9)
- **`allowedActions` คำนวณใน service จาก `status-machine.ts`** ตามผู้ที่เปิดดู: งาน OVERDUE เดียวกัน — Staff ที่ไม่ได้รับผิดชอบได้ `[]`, คนรับผิดชอบได้ `RETURN`, Admin ได้ `RETURN, ASSIGN`
- **DTO type มาจาก return type ของ service** (`Awaited<ReturnType<typeof getEvent>>`): เพิ่ม field ใน service แล้ว DTO รู้ทันที ไม่ต้องเขียน type ซ้ำ
- `?status=A&status=B`: Express (query parser แบบ simple) ให้ array เมื่อ key ซ้ำ แต่ให้ string เมื่อมีค่าเดียว → schema รับทั้ง 2 แบบแล้วแปลงเป็น array เสมอ

## 40. สร้าง / แก้ / ลบ Event (`POST`, `PATCH`, `DELETE /events`)
- **PATCH ส่งครบทุกช่อง** (ต่างจาก PATCH สินค้าที่ส่งเฉพาะช่องที่แก้): วันที่ 3 ค่า (`startAt`, `endAt`, `prepDays`) ต้องมาพร้อมกันถึงจะคำนวณช่วงจองได้ และ `items` เป็นชุดที่แทนที่ของเดิม — ใช้ Zod schema ตัวเดียวกับ POST; ไม่มีปัญหา lost update แบบสินค้าเพราะเจ้าของงานมีคนเดียว
- **"ห้ามของานย้อนหลัง" อยู่ใน Zod** (`planSchedule(body).prepareStartAt >= new Date()`, path `startAt`) → ได้ 400 `VALIDATION_ERROR` แบบรายช่อง ฟอร์มแสดงใต้ช่องได้เลยด้วย `setServerErrors` — ข้อเสีย: schema ขึ้นกับเวลาปัจจุบัน (ไม่ pure) แต่ยอมรับได้เพราะเป็นกฎที่ต้องเช็คตอนรับ request อยู่แล้ว
- **ล็อกแถว Event ตอนแก้/ลบ** (`lockVisibleEvent`): การแก้มีหลายคำสั่ง (ลบ items เก่า, อัปเดต event, สร้าง items ใหม่) → ถ้าไม่ล็อก ลูกค้าอ่านสถานะ SUBMITTED แล้ว Staff กด start-review แทรกเข้ามา → ลูกค้าแก้งานที่กำลังถูก review อยู่; ล็อกแล้ว start-review (ซึ่ง `UPDATE ... WHERE status = 'SUBMITTED'` ต้องได้ row lock เหมือนกัน) จะรอจนการแก้เสร็จ แล้วเห็นข้อมูลชุดใหม่
  - ทดสอบจริง: psql ถือล็อก 3 วินาที → PATCH รอ 2.44 วินาที (ปกติ 0.02)
  - **เช็คว่ามองเห็นได้ก่อนล็อก**: คนนอกยิง PATCH ใส่ id งานคนอื่น → ได้ 404 โดยไม่เคยถือล็อกแถวนั้น (ไม่งั้นใช้ request ไปขวางงานคนอื่นได้); ทำได้เพราะเจ้าของงานไม่มีวันเปลี่ยน
  - **อ่านใหม่หลังได้ล็อก**: สถานะที่อ่านก่อนล็อกอาจเก่าแล้ว (ระหว่างรอ อีก transaction อาจเปลี่ยนไป) → ตัดสินด้วยข้อมูลหลังล็อกเท่านั้น
- **`assertAllowed` แปลงผลของ state machine เป็น HTTP**: `FORBIDDEN` → 403, `WRONG_STATUS` → 409 `INVALID_STATUS` (`details.status`), `TOO_EARLY` → 409 — ใช้ซ้ำใน transitionStatus (BE-9)
- **`requireRole(CUSTOMER)` ที่ route + state machine ใน service** (defense in depth): route บอกให้เห็นทันทีว่าใครเรียกได้ ส่วน service เช็คกฎที่ละเอียดกว่า (เจ้าของ, สถานะ)
- **สินค้าที่ไม่มีอยู่หรือถูกลบ → 409 `PRODUCT_UNAVAILABLE`** พร้อม `productIds` ทุกตัว (ไม่หยุดที่ตัวแรก) → ฟอร์มชี้ได้ทีเดียวว่าต้องเอาตัวไหนออก
- **สินค้าซ้ำ → 400 จาก Zod** ก่อนถึง DB (มี unique constraint ใน DB รับอีกชั้น แต่ข้อความจาก Zod ชัดกว่า P2002)
- สคริปต์ทดสอบ: การต่อ JSON ใน shell พังง่าย (quote ซ้อน) → ใช้ Node script (`fetch` + `JSON.stringify`) สำหรับ request ที่มี body ซับซ้อน

## 41. เปลี่ยนสถานะ: `transitionStatus`, submit, cancel (`events.transitions.service.ts`)
- **ทางเดียวที่เปลี่ยนสถานะได้**: ทุก action (และ cron ใน Step 5) เรียก `transitionStatus` → state machine, การกันชนกัน และ history ข้ามไม่ได้
- **Optimistic concurrency** (`UPDATE ... WHERE id = ? AND status = <ที่อ่านได้> AND assigned_staff_id = <ที่อ่านได้>`): ไม่ล็อกตอนอ่าน แต่ตอนเขียนเช็คว่าสิ่งที่ใช้ตัดสินยังเหมือนเดิม — 0 แถว = มีคนเปลี่ยนไปก่อน → 409 `STATUS_CHANGED`
  - ทดสอบ: กด submit พร้อมกัน 2 ครั้ง → 200 + 409 `STATUS_CHANGED`, history มีแถวเดียว (ไม่ submit ซ้ำ)
  - ทำไมใส่ assignee ด้วย: กฎของ Staff ขึ้นกับว่าใครรับผิดชอบ — ถ้า Admin เปลี่ยนคนรับผิดชอบระหว่างนั้น การตัดสินเดิมใช้ไม่ได้แล้ว
  - เทียบกับ BE-8 (pessimistic, `FOR UPDATE` ก่อนอ่าน): การแก้งานมีหลายคำสั่งจึงต้องถือล็อกตลอด; การเปลี่ยนสถานะเป็น UPDATE คำสั่งเดียว → optimistic พอและไม่ต้องถือล็อกระหว่างเช็ค
- **hook ทำงานหลัง UPDATE ใน transaction เดียวกัน**: hook throw → rollback ทั้งหมด รวมสถานะที่เพิ่งเปลี่ยน (ทดสอบ: submit DRAFT ที่มีสินค้าถูกลบ → 409 และสถานะยังเป็น DRAFT, history ไม่เพิ่ม)
- **ลำดับล็อก Event → Product (กัน deadlock)**: UPDATE สถานะได้ล็อกแถว Event ก่อน แล้ว hook ค่อยล็อก Product `ORDER BY id FOR UPDATE` — ถ้าทุก transaction ล็อกตามลำดับเดียวกัน จะไม่มีวงรอกันเป็นวงกลม (deadlock ต้องมี A รอ B และ B รอ A)
- **ปิด race "ลบสินค้า vs submit"** (TODO ของ Step 4): submit ล็อกแถวสินค้าแล้วค่อยเช็ค `isActive`; DELETE ล็อกแถวเดียวกันแล้วค่อยนับงาน SUBMITTED+ → ฝั่งที่มาทีหลังรอ แล้วเห็นผลของอีกฝั่ง
  - ทดสอบยิงพร้อมกัน: ลบชนะ → submit 409 `PRODUCT_UNAVAILABLE`; หน่วง DELETE 5–40ms ให้ submit ชนะ → ลบ 409 `PRODUCT_IN_USE` — ไม่มีรอบไหนสำเร็จทั้งคู่
  - ทำไมเห็นกันได้: PostgreSQL ระดับ READ COMMITTED (ค่าเริ่มต้น) — แต่ละคำสั่งเห็นข้อมูลที่ commit แล้ว ณ ตอนเริ่มคำสั่งนั้น; ฝั่งที่รอล็อกจะอ่านหลังอีกฝั่ง commit จึงเห็นค่าใหม่
- **warnings ไม่บล็อก submit**: ของไม่พอแค่เตือน (Staff เป็นคนตัดสิน และอาจมีงานอื่นถูกยกเลิกก่อน approve); approve (Step 5) คือที่เช็คจริง — ใช้ `freeUnits` ตัวเดียวกับ `GET /products/availability`
- **`TOO_LATE` อยู่ใน state machine** (`notAfter: prepareStartAt` ของ SUBMIT) ไม่ใช่ใน service → ปุ่ม Submit หายจาก `allowedActions` เองเมื่อเลยเวลา (ทดสอบโดยใช้ psql เลื่อน `prepare_start_at` ของ DRAFT ทดสอบไปเมื่อวาน เพราะผ่าน API สร้างแบบนั้นไม่ได้)
- `assertAllowed` มี `switch` ครอบทุก `Denial` และ TypeScript ฟ้องทันทีเมื่อเพิ่ม `TOO_LATE` แล้วยังไม่จัดการ (exhaustiveness check จาก return type ที่ไม่รวม `undefined`)
- submit ล้าง `rejectReason` เดิม: ส่งใหม่แล้วไม่ควรเห็นเหตุผลเก่าค้าง — เหตุผลยังอยู่ใน `note` ของ history ตอน reject

## 42. หน้า "งานของฉัน" (FE-9)
- **ไม่มี "create แล้ว submit" ใน request เดียว**: submit คือการเปลี่ยนสถานะของงานที่มีอยู่แล้ว (`POST /events/:id/submit`) จึงต้องมี id ก่อน — ปุ่ม "Save & submit" บนฟอร์มยิง 2 request ต่อกัน ถ้าตัวที่ 2 พัง งานยังอยู่เป็น DRAFT ไม่หาย และ backend ยังมีทางเปลี่ยนสถานะทางเดียว (`transitionStatus`)
- `?status=` ที่ไม่รู้จักใน URL ถูกทิ้ง (`STATUSES.find`) แทนที่จะส่งต่อไปให้ backend ตอบ 400 — URL พิมพ์มือได้ จึงถือว่าเป็น input ที่เชื่อไม่ได้
- mutation ของ Event invalidate ทั้ง `eventKeys.all` และ `productKeys.all` เพราะสถานะงานเปลี่ยนจำนวนของว่าง (เช่น ยกเลิกงานที่ approve แล้ว = ของกลับมาว่าง)
- `Pagination` + `readPage` ย้ายไป `components/pagination.tsx` ใช้ร่วมกันทุก list

## 43. ฟอร์มสร้าง/แก้ไข Event (FE-10)
- **เวลาไทยเสมอ** (`lib/datetime.ts`): `<input type="datetime-local">` ให้ค่า "2026-12-20T18:00" ที่ไม่มี timezone — ถ้าใช้ `new Date(value)` เบราว์เซอร์จะตีความตาม timezone ของเครื่องผู้ใช้ (คนที่ตั้งเครื่องเป็นเวลาญี่ปุ่นจะได้งานเร็วไป 2 ชม.) จึงต่อ `+07:00` เองทุกครั้ง; ขากลับ (แก้ไข) เลื่อน instant +7 ชม. แล้วอ่านแบบ UTC
  - `Date.parse('2026-02-31T…')` ไม่ error แต่ปัดเป็น 3 มี.ค. → เช็คว่าแปลงกลับแล้วได้ค่าเดิม (round-trip)
- **ข้อมูล 2 แหล่งในฟอร์ม**: catalogue (`GET /products` ชื่อ/ราคา โหลดครั้งเดียว) + availability (`GET /products/availability` ของว่างตามวันที่ ยิงใหม่เมื่อวันเปลี่ยน) จับคู่ด้วย `productId` — availability ยิงเมื่อวันที่ใช้ได้แล้วเท่านั้น (`skipToken`) ไม่ยิงทุกครั้งที่พิมพ์ไม่ครบ
- สินค้าที่ถูกลบหลังสร้าง DRAFT ไม่อยู่ใน catalogue (ลูกค้าเห็นแค่ active) → เติมกลับจาก `event.items` เป็นตัวเลือก "(no longer available)" ไม่งั้น `<select>` จะว่างเปล่าและลูกค้าไม่รู้ว่าต้องลบแถวไหน
- **ยอดรวมบนฟอร์มเป็น preview** (number ของ JS ได้ เพราะแค่แสดง) — ยอดจริงและ snapshot ราคา backend คำนวณด้วย Decimal ตอนบันทึก
- `satisfies z.ZodType<EventInput>`: ถ้า output ของ schema ฟอร์มไม่ตรงกับ body ของ API, typecheck ฟ้อง (FE กับ BE ใช้ schema คนละไฟล์ จึงต้องมีตัวกันหลุด)
- Zod 4: refine ระดับ object ยังรันถ้า error ของช่องไม่ได้ `abort` — เช่น prepDays = 31 ได้ทั้ง "At most 30" และ "Preparation would start in the past"

## 44. หน้ารายละเอียด Event (FE-11)
- **ปุ่มมาจาก `allowedActions` ของ backend เท่านั้น** — FE ไม่รู้กฎว่าสถานะไหนกดอะไรได้ (กฎอยู่ที่ `RULES` ใน state machine ที่เดียว) ถ้าเพิ่มกฎใหม่ เช่น `TOO_LATE` ปุ่มก็หายเองโดยไม่ต้องแก้ FE; การซ่อนปุ่มเป็นแค่ UX — backend เช็คซ้ำทุก action
- ข้อความ "ทำไมปุ่ม Submit หายไป" อนุมานจาก allowedActions (DRAFT/REJECTED + มี EDIT แต่ไม่มี SUBMIT = เลยวันเตรียมแล้ว) ไม่ได้คำนวณเวลาเองบน FE
- Event ของลูกค้าคนอื่นตอบ 404 (ไม่ใช่ 403) → หน้าแสดง "Event not found" เหมือน id ที่ไม่มีจริง ไม่เผยว่ามีงานนี้อยู่ (IDOR)
- ยืนยันก่อน Cancel/Delete ด้วย AlertDialog ที่เปิดค้างระหว่างรอ request (ผลผูกกับการกดครั้งนั้น); Submit ไม่ต้องยืนยันเพราะยังแก้/ยกเลิกต่อได้
- ลบ draft แล้ว `removeQueries` รายละเอียดทิ้ง (refetch ก็ได้แค่ 404) แล้วค่อย invalidate list

## 45. Action ของ Staff (BE-10)
- ทุก action เป็น function สั้นๆ ที่เรียก `transitionStatus` ผ่าน `act()` แล้วคืนรายละเอียดงานตามมุมมองของผู้กด — ส่วนที่ต่างกันมีแค่ `data` (เช่น `rejectReason`), `note` และ `hook` (start-review ตั้งคนรับผิดชอบ)
- **สิทธิ์ 2 ชั้น**: `staffOnly` (role) กันลูกค้าตั้งแต่ middleware; state machine ตัดสินว่า Staff คนไหน (คนรับผิดชอบหรือ Admin) — ส่วน `validate(schema)` แค่เช็ครูปแบบ input ไม่เกี่ยวกับสิทธิ์; ทุกเส้นมี `validate()` ตัวเดียวด้วย schema ของ endpoint นั้น (reject/return ใช้ schema ที่รวม `params.id` + body ไว้แล้ว ไม่ใส่ตัวเช็ค id ซ้ำ เพราะ `validate()` ตัวหลังเขียนทับ `req.validated`)
- **หยิบงานพร้อมกัน**: Staff 2 คนกด start-review งานเดียวกันพร้อมกัน → `UPDATE ... WHERE status = 'SUBMITTED' AND assigned_staff_id IS NULL` สำเร็จได้แถวเดียว คนหลังได้ 409 `STATUS_CHANGED` (ทดสอบแล้ว) — ไม่มีงานที่มีคนรับผิดชอบ 2 คน
- start-review ตั้งคนรับผิดชอบใน hook เฉพาะเมื่อยังว่าง: Admin ที่กดเองจะไม่ทับคนที่ Admin มอบหมายไว้ก่อน และงานที่ลูกค้าส่งใหม่หลังถูก reject กลับไปหาคนเดิม (รู้บริบทดีที่สุด)
- body ของ `return` เป็น optional ทั้งก้อน: POST ที่ไม่มี body ใน Express 5 ได้ `req.body = undefined` → schema แปลงเป็น `{}`

## 46. Approve: เช็ค stock จริง (BE-11)
- **ที่เดียวที่กันจองเกิน**: ฟอร์ม (availability) และ submit (warnings) เป็นแค่ตัวช่วย — approve ล็อกแถว Product แล้วคำนวณ `freeUnits` ใหม่ใน transaction เดียวกัน ไม่พอ → throw → rollback สถานะกลับเป็น UNDER_REVIEW
- **ไม่นับงานตัวเอง** (`excludeEventId`): `transitionStatus` ทำ `UPDATE status = 'APPROVED'` ก่อนรัน hook → ใน transaction นี้งานเป็นสถานะจองจริงแล้ว ถ้าไม่ตัดออกจะนับตัวเองซ้ำ (ขอ 4 จาก stock 4 → "ว่าง 0" → 409 ผิด) — มี test ข้อ "ขอ 4 จาก 4 ต้องผ่าน" กันพลาด
- **peak ไม่ใช่ผลรวม**: งาน A (2 ชิ้น) กับ B (2 ชิ้น) ไม่ทับกันเอง แต่งาน C ช่วงยาวทับทั้งคู่ → ผลรวม = 4 (ไม่พอ) แต่จริงๆ ใช้พร้อมกันสูงสุด 2 → C ได้อีก 2 (ทดสอบแล้วผ่าน)
- **พิสูจน์ว่าล็อกจำเป็น** (race แบบ check-then-act): approve 2 งานที่ขอ 3+3 จาก stock 4 พร้อมกัน 8 รอบ
  - ปิด `lockProducts` ชั่วคราว → `200/200` ทุกรอบ = จองไป 6 จาก 4 (ทั้งสอง transaction อ่าน "ว่าง 4" ก่อนอีกฝั่ง commit)
  - มีล็อก → `200/409` ทุกรอบ: ฝั่งที่สองรอล็อกจนฝั่งแรก commit แล้วอ่านใหม่ (READ COMMITTED) เห็นว่าเหลือ 1
- ทำไมล็อกแถว **Product** ไม่ใช่แถว Event: ของที่แย่งกันคือสินค้า — 2 งานคนละแถว Event ล็อกของตัวเองก็ไม่ได้กันกัน; ทุกคนที่เปลี่ยนจำนวนที่จอง/stock ของสินค้า (approve, Admin ลด stock, ลบสินค้า, ปรับวันใน BE-12) ต้องผ่านล็อกแถวสินค้าเดียวกัน
- `lockProducts` + `findShortages` ใช้ร่วมกันระหว่าง submit (เตือน) กับ approve (บล็อก) → กฎ "ไม่พอ" มีที่เดียว

## 47. ปรับวัน, เปลี่ยนคนรับผิดชอบ, แยกไฟล์ service (BE-12)
- **แยกไฟล์ตามหน้าที่ แต่ยังเป็นชั้นเดียวกัน**: "ชั้น" (layer) คือหน้าที่ของโค้ด ไม่ใช่จำนวนไฟล์ — service ของ events ยาวเกินไฟล์เดียว จึงแยกเป็น `events.service.ts` / `events.transitions.service.ts` / `events.staff.service.ts` / `events.stock.service.ts` และตั้งชื่อลงท้าย `.service.ts` ให้เห็นทันทีว่าเป็น service
- **กับดักใน `transitionStatus`** (แก้แล้ว): แถว event ที่อ่านตอนเริ่มยังไม่ได้ล็อก ถ้า Admin ขยายวันคืนแล้ว commit ระหว่างนั้น approve จะเช็คของด้วยช่วงวันเก่า (สั้นกว่า) → จองเกินได้ → ตอนนี้อ่านแถวใหม่หลัง UPDATE (ถือล็อกแล้ว) แล้วส่งให้ hook
  - optimistic guard (`WHERE status, assignee`) กันได้แค่สิ่งที่อยู่ใน WHERE — ข้อมูลอื่นที่ hook ใช้ต้องอ่านใหม่ใต้ล็อก
- ปรับวันของงานที่จองของอยู่แล้ว = เปลี่ยนจำนวนที่ถูกจองในช่วงเวลา → ต้องเช็คเหมือน approve (ล็อก Product + `freeUnits` ไม่นับตัวเอง); งานที่ยังไม่ approve ไม่ต้องเช็ค (approve จะเช็คเอง)
- error ที่ขึ้นกับนาฬิกา (วันเตรียมย้อนไปในอดีต) เช็คใน service ไม่ใช่ Zod (ต้องรู้ `startAt` จาก DB) แต่ส่งรูปเดียวกับ Zod (`fieldErrors`) → FE แสดงใต้ช่องได้ด้วย `setServerErrors` ตัวเดิม
- ปรับวัน/เปลี่ยนคนไม่เปลี่ยนสถานะ แต่บันทึกใน `event_status_histories` (`fromStatus = toStatus` + note) เพื่อให้ audit log ครบว่าใครเปลี่ยนอะไรเมื่อไหร่
- เปลี่ยนคนรับผิดชอบทำให้ action ที่คนเดิมกดค้างอยู่ได้ 409 `STATUS_CHANGED` เอง เพราะ `transitionStatus` มี `assigned_staff_id` ใน WHERE
- ข้อความ error ใช้ตาราง `ACTION_PHRASES` (`Record<EventAction, string>`) แทนการแปลงชื่อ action อัตโนมัติ ("You can't edit schedule this event" → "You can't change the schedule of this event") — เพิ่ม action ใหม่แล้วลืมใส่ข้อความ typecheck จะฟ้อง

## 48. Filter คิวงานของ Staff (BE-13)
- filter แต่ละตัวเป็นเงื่อนไขใน `AND: [...]` ต่อจาก `visibleTo(user)` เสมอ → filter ใดๆ จาก URL ทำได้แค่ "แคบลง" ไม่มีทางขยายเกินสิ่งที่ผู้ใช้มองเห็น (ลูกค้าส่ง `assignee` มาก็ถูกเมิน)
- ช่วงวัน `from`/`to` = งานที่วันงาน **ทับ** ช่วงนั้น (`endAt > from AND startAt < to`) แบบเดียวกับการเช็คการจอง ไม่ใช่ "เริ่มในช่วง" — งานที่เริ่มก่อนแต่ยังจัดอยู่ก็ต้องโผล่
- `q` ใช้ `contains` + `mode: 'insensitive'` (= `ILIKE '%q%'`) ซึ่ง B-tree index ช่วยไม่ได้ → scan ทุกแถวที่ผ่าน filter อื่น; ข้อมูลหลักพันแถวไม่มีปัญหา ถ้าโตค่อยเพิ่ม `pg_trgm` + GIN index (จุดที่มักโดนถาม: ทำไม `LIKE 'abc%'` ใช้ index ได้แต่ `'%abc%'` ไม่ได้)

## 49. คิวงานของ Staff (FE-12)
- ช่วงวันใน URL เก็บเป็นวันที่ (`2026-12-15`) ไม่ใช่ ISO instant → ลิงก์อ่านง่ายและแชร์ได้; แปลงเป็นเวลาเที่ยงคืนไทยตอนเรียก API เท่านั้น
- "ถึงวันที่ 20" ผู้ใช้หมายถึงรวมทั้งวันที่ 20 → ส่ง `to` = เที่ยงคืนของวันที่ 21 (ช่วงแบบ half-open `[from, to)` เหมือนฝั่ง backend จึงไม่ต้องใช้ 23:59:59.999)
- `<EventTable>` ใช้ร่วมกันทั้ง 2 หน้า: ต่างกันแค่ลิงก์ (`hrefFor`) และคอลัมน์เพิ่มของ Staff → แก้รูปตารางที่เดียว
- ค่าใน URL ที่ไม่ถูกต้อง (สถานะไม่มีจริง, วันที่ผิดรูป) ถูกทิ้งตั้งแต่ `readFilters` — ส่วน `assignee` ที่ไม่ใช่ UUID จะได้ 400 จาก backend และแสดงเป็นข้อความ error พร้อมปุ่ม Try again

## 50. หน้ารายละเอียดงานของ Staff (FE-13)
- **ปุ่มมาจาก `allowedActions` เท่านั้น**: FE ไม่รู้ว่าใครเป็นคนรับผิดชอบหรือถึงวันเตรียมงานหรือยัง — backend ใช้ตาราง `RULES` ตัวเดียวทั้งตอนสร้างรายการปุ่มและตอนเช็คจริง ปุ่มบนหน้าจอจึงตรงกับสิ่งที่ backend ยอมให้ทำเสมอ (ถ้า FE เขียนกฎซ้ำ วันหนึ่งสองที่จะไม่ตรงกัน)
- ใช้ `EventDetailView` ตัวเดียวกับลูกค้าแล้วสลับด้วย `view: 'customer' | 'staff'`: page เป็น Server Component ส่ง function หรือ component ข้ามไปฝั่ง Client ไม่ได้ (serialize ไม่ได้) จึงส่งเป็น string แทน
- dialog ปรับวันส่ง **เฉพาะช่องที่แก้** (`dirtyFields`): ถ้าส่ง `prepDays` เดิมกลับไปตอนงาน PREPARING แล้ว backend จะตอบ 409 ทั้งที่ผู้ใช้แก้แค่วันคืน; และกัน lost update ถ้ามีคนอื่นแก้อีกช่องไปพร้อมกัน
- 409 `INSUFFICIENT_STOCK` มี `details.items` → `describeShortage` แปลงเป็น "CCTV Kit: 1 free, 3 needed" ให้ Staff รู้ว่าต้องลดอะไร; mutation ทุกตัว invalidate ใน `onSettled` → ถึงจะพัง (เช่นมีคนเปลี่ยนสถานะไปก่อน) หน้าจอก็โหลดสถานะล่าสุดเอง
- ประวัติที่สถานะไม่เปลี่ยน (`fromStatus = toStatus`: ปรับวัน, เปลี่ยนคนรับผิดชอบ) แสดง note เป็นหัวข้อแทน "Approved → Approved"
