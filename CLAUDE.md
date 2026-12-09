# CrowdSafe — Project Context

**ชื่อโปรเจค:** CrowdSafe · **repo:** `crowdsafe` · **คำอธิบาย:** Safety monitoring equipment request & deployment system
(ห้ามใช้ชื่อบริษัทหรือชื่อผลิตภัณฑ์ของ Canal One ในชื่อโปรเจค)

> Portfolio project สำหรับสัมภาษณ์งานตำแหน่ง Full Stack Developer ที่ **Canal One** (canalone.io)
> ไฟล์นี้สรุปการตัดสินใจทั้งหมดจากการวางแผนกับ Claude บนเว็บ — อ่านก่อนเริ่มทำงานทุกครั้ง

## เป้าหมายของโปรเจค
- โชว์ทักษะ Full Stack (Next.js + Node/Express + PostgreSQL) ในโดเมนที่ใกล้กับธุรกิจของ Canal One
- Canal One ทำ AI video analytics บน CCTV เดิม (ระบบ ASAP: ตรวจจับไฟ ควัน บุกรุก น้ำท่วม อุบัติเหตุ PPE), บริการโดรน, เซนเซอร์สิ่งแวดล้อม, IOC และแจ้งเตือนผ่านแอป/LINE/วิทยุ/ไซเรน
- เน้น logic และโครงสร้างโค้ดที่ดีมากกว่าความสวยของ UI

## แนวคิดของระบบ
เว็บให้ลูกค้าส่งคำขอติดตั้ง/ยืมอุปกรณ์เฝ้าระวังความปลอดภัยสำหรับงาน (Event)
อุปกรณ์ตัวอย่าง: ชุดกล้อง AI CCTV, โดรน, เซนเซอร์ควัน/ความร้อน, เครื่องตรวจ PPE

### Roles
- **Customer**: สร้าง Event (ชื่องาน, วัน/เวลาเริ่ม-จบ, จำนวนคน, อุปกรณ์ที่ต้องการ + จำนวน, งบประมาณ) และดูสถานะ Event ของตัวเอง
- **Staff**: ดู Event เพื่อประเมิน แล้ว approve/reject และดำเนินงานต่อ
- **Admin**: ทำได้ทุกอย่างเหมือน Staff + จัดการ stock สินค้า (เพิ่ม/แก้/ลบ, จำนวนชิ้น)

### ฟีเจอร์หลัก (จุดขายตอนสัมภาษณ์)
1. **จอง stock ตามช่วงวัน**: ของว่าง = totalStock − จำนวนที่ถูกจองในช่วงวันที่ทับกัน ต้องใช้ transaction + row lock (`SELECT ... FOR UPDATE`) กันจองเกินเมื่อมีคนกดพร้อมกัน ← หัวใจของโปรเจค เขียน unit test ให้ส่วนนี้
2. **สถานะของ Event**: Draft → Submitted → Under Review → Approved / Rejected → Deployed → Returned พร้อม audit log (StatusHistory: ใคร เปลี่ยนเป็นอะไร เมื่อไหร่)
3. **สิทธิ์ตาม role**: เช็คที่ Express middleware (`auth`, `requireRole`) ไม่ใช่แค่ซ่อนปุ่มใน UI
4. Staff ประเมินงาน: เทียบอุปกรณ์ที่ขอกับจำนวนคนและงบ
5. (ทำเพิ่มถ้ามีเวลา) แจ้งเตือน LINE Messaging API, dashboard การใช้อุปกรณ์, หน้า incident log จำลอง

## Business Rules (ตัดสินใจแล้ว)

### สถานะของ Event
```
DRAFT → SUBMITTED → UNDER_REVIEW → APPROVED → PREPARING → DEPLOYED → AWAITING_RETURN → RETURNED
                                 ↘ REJECTED → (แก้ไข) → SUBMITTED            ↘ OVERDUE → RETURNED
CANCELLED: ยกเลิกได้จาก DRAFT, SUBMITTED, UNDER_REVIEW, REJECTED, APPROVED (ก่อน PREPARING)
```
- สถานะที่ "จองของจริง" (นับเป็นของที่ถูกใช้): APPROVED, PREPARING, DEPLOYED, AWAITING_RETURN, OVERDUE
- DEPLOYED → AWAITING_RETURN: cron job เปลี่ยนเมื่อเลย endAt **และ** Staff กดเองได้
- AWAITING_RETURN → OVERDUE: cron job เปลี่ยนเมื่อเลย returnDueAt **และ** Staff กดเองได้
- cron และปุ่ม manual เรียก service function เดียวกัน (`transitionStatus`) ซึ่งเช็คว่าสถานะปัจจุบันเปลี่ยนไปสถานะใหม่ได้ (state machine) และบันทึก StatusHistory (cron ใช้ actor = SYSTEM / changedById = null)
- การเปลี่ยนสถานะต้อง idempotent: `UPDATE ... WHERE id = ? AND status = <สถานะเดิม>` กัน cron กับ Staff เปลี่ยนชนกัน

### Customer
- สมัครสมาชิกเองได้
- Event: ชื่องาน, startAt, endAt, สถานที่, รายการอุปกรณ์ + จำนวน, งบประมาณ, จำนวนคน, จำนวนวันเตรียมงานล่วงหน้า (ลูกค้าเสนอ Staff ปรับได้ — UI กรอกเป็นจำนวนวัน แต่ backend แปลงเป็น `prepareStartAt` ก่อนบันทึก)
- แก้ไขได้เฉพาะสถานะ DRAFT, SUBMITTED, REJECTED (ถ้าแก้ตอน REJECTED แล้วส่งใหม่ → SUBMITTED)
- **ลบจริงได้เฉพาะ DRAFT** สถานะอื่นใช้ยกเลิก (CANCELLED)
- เห็นเหตุผลที่ถูก reject
- วันเวลาบนฟอร์มกรอกด้วย `<input type="datetime-local">` และ**ตีความเป็นเวลาไทย (+07:00) เสมอ** ไม่ว่าเครื่องผู้ใช้ตั้ง timezone อะไร
- ห้ามของานที่เตรียมไม่ทัน: `prepareStartAt` ต้องไม่อยู่ในอดีต (เช็คตอนสร้าง, แก้ไข, submit); `prepDays` 0–30 — DRAFT/REJECTED ที่เลย `prepareStartAt` แล้ว submit ไม่ได้ (409 `TOO_LATE`, ปุ่มหายจาก `allowedActions`) ต้องแก้วันก่อน
- รายการอุปกรณ์ 1–20 รายการต่องาน, จำนวน 1–1,000 ต่อรายการ, ห้ามสินค้าซ้ำ; สร้าง/แก้ด้วยสินค้าที่ถูกลบแล้ว → 409 `PRODUCT_UNAVAILABLE` (`details.productIds`) — DRAFT เดิมที่สินค้าถูกลบทีหลังเปิดดูได้พร้อมคำเตือน แต่ต้องเอาออกก่อน submit
- หน้า `/my-events`: filter สถานะ + แบ่งหน้า 10 ต่อหน้าใน URL เรียงตาม `startAt` ล่าสุดก่อน

### Staff
- ดู Event, เริ่ม review (SUBMITTED → UNDER_REVIEW), Approve หรือ Reject (**บังคับใส่เหตุผล**)
- **คนรับผิดชอบ (`assignedStaffId`)**: Staff หยิบงานเอง — กด "เริ่ม review" แล้วระบบตั้งให้เป็นคนรับผิดชอบอัตโนมัติ; Admin เปลี่ยนคนรับผิดชอบได้
- Staff ทุกคนดูงานทั้งหมดและหยิบงานที่ยังไม่มีคนรับได้ แต่ action หลังจากนั้นทำได้เฉพาะคนรับผิดชอบหรือ Admin
- Staff/Admin **ไม่เห็น DRAFT** (งานร่างของลูกค้ายังไม่ใช่คำขอ) — GET list ไม่มี, GET รายละเอียด → 404
- ปุ่ม PREPARING (เมื่อถึงช่วงเตรียมงาน), DEPLOYED (ติดตั้งเสร็จ), RETURNED (คืนของแล้ว)
  - PREPARE กดได้เมื่อถึง `prepareStartAt` แล้วเท่านั้น (ก่อนหน้านั้นของอาจยังถูกงานอื่นถือ); MARK_OVERDUE กดได้เมื่อเลย `returnDueAt` แล้วเท่านั้น
- กำหนด returnDueAt ได้ (ค่าเริ่มต้น = endAt + 5 วัน) และปรับจำนวนวันเตรียมงานได้
- ถ้าปรับวันเตรียมหรือวันคืนหลัง approve แล้ว → ต้องเช็คของว่างใหม่

### Admin
- ทำได้ทุกอย่างเหมือน Staff กับทุกงาน + เปลี่ยนคนรับผิดชอบ
- สร้างบัญชี Staff: **ยังไม่ทำหน้า UI** ใช้ seed แทน
- จัดการอุปกรณ์: เพิ่ม/ลบ, เพิ่ม/ลดจำนวน stock
- ลดจำนวน stock ต่ำกว่าจำนวนที่ถูกจองสูงสุดในอนาคตไม่ได้ — "สูงสุด" = **peak** (จำนวนที่ใช้พร้อมกันมากที่สุด คำนวณแบบ sweep line) ไม่ใช่ผลรวมทุกงาน
- ลบอุปกรณ์: (1) ห้ามลบถ้ามี Event ในสถานะ SUBMITTED ถึง OVERDUE ใช้อยู่ (2) ใช้ soft delete ด้วย `isActive = false` อุปกรณ์จะหายจากหน้าสร้าง Event แต่ประวัติยังอยู่ ส่วน DRAFT ที่มีอุปกรณ์นี้จะแสดงคำเตือนว่าอุปกรณ์นี้ไม่มีให้บริการแล้ว (3) กู้คืนได้ (`isActive = true`)
- รายการสินค้าแบ่งหน้าเหมือน list อื่น (หน้า Admin แสดง 10 ต่อหน้า) เรียงตามชื่อ + id; รูปสินค้า version แรกรับแค่ URL `https://` (อัปเกรดเป็นอัปโหลดผ่าน presigned URL ไป object storage ได้ใน Step 6)

### ราคาและ snapshot
- สินค้ามีราคาต่อชิ้น (unitPrice) ไม่คิดตามวัน; ค่าใช้จ่ายรวม = Σ(quantity × unitPrice)
- DRAFT: แสดงราคาปัจจุบันของสินค้าเสมอ
- ตอน Submit: บันทึก snapshot `productName`, `unitPrice` ลง EventItem
- ถ้าลูกค้าแก้ไขตอน SUBMITTED/REJECTED: snapshot ใหม่ด้วยราคาปัจจุบัน (ลูกค้าเห็นราคาบนฟอร์มตอนกดส่ง จึงรู้ตัวเสมอ)
- Admin แก้ราคาสินค้า ไม่กระทบ Event ที่ submit ไปแล้ว

### ช่วงเวลาที่ของถูกจอง (reservation window)
- ช่วงที่กันของ = `prepareStartAt` → `returnDueAt` (เก็บเป็นคอลัมน์จริงทั้งคู่ ทำ index ได้ และ query ด้วย Prisma ปกติได้)
- **ไม่เก็บ `prepDays`** เพื่อไม่ให้มีข้อมูลซ้ำซ้อน (single source of truth); จำนวนวันเตรียมงานบน UI คำนวณจาก `startAt − prepareStartAt`
- เมื่อลูกค้าหรือ Staff เลื่อน `startAt` ต้องเลื่อน `prepareStartAt` ตามด้วย → ทุกการแก้ไขวันที่ต้องผ่าน service function เดียว (`updateEventSchedule`)
- ลูกค้าเลื่อน `endAt` → `returnDueAt` **เลื่อนตามด้วยระยะเท่ากัน** (ไม่ reset เป็น endAt + 5) เพื่อไม่ทับวันคืนที่ Staff ขยายไว้ (`reschedule` ใน `domain/schedule.ts`)
- ใช้ช่วงนี้เช็คของว่าง ไม่ใช่แค่วันงาน

### การเช็คของว่าง
- ฟอร์มสร้าง Event: แสดงของว่าง (เพื่อ UX เท่านั้น ไม่ได้รับประกันว่าจองได้) — รายชื่อสินค้าจาก `GET /products`, จำนวนว่างจาก `GET /products/availability?startAt=&endAt=&prepDays=` (บังคับครบ 3 ค่า; backend คำนวณช่วงจองเองด้วย `planSchedule` → FE ไม่รู้กฎ +5 วัน)
- ตอน Submit: เช็คแบบไม่ล็อก ถ้าไม่พอให้เตือน
- ตอน Approve: **เช็คจริง** ใน transaction + `SELECT ... FOR UPDATE` ล็อกแถว Product (เรียงตาม productId กัน deadlock)
- **ลำดับล็อกทั้งระบบ: แถว Event ก่อน แล้วแถว Product เรียงตาม id** — `transitionStatus` ทำ `UPDATE` สถานะ (ได้ล็อก Event) ก่อนรัน hook ที่ล็อก Product
- เช็คซ้ำเมื่อ: Staff ปรับวันเตรียมหรือวันคืน, Admin ลด stock
- ของที่ถูกใช้ = ผลรวม quantity ของ EventItem ที่ Event อยู่ในสถานะจองจริงและช่วงเวลาทับกัน (`a.start < b.end AND a.end > b.start`) — version แรกใช้ผลรวม (ปลอดภัย ไม่จองเกินแน่นอน) แต่อาจคิดว่าของไม่พอทั้งที่จริงพอ อัปเกรดเป็นคำนวณ peak รายวันได้ทีหลัง
- **ของที่ยังไม่คืนนับว่าจองต่อไม่มีกำหนดจนกว่าจะ RETURNED**: Event ในสถานะจองจริงที่เลย `returnDueAt` แล้ว (OVERDUE หรือ cron ยังไม่ทันเปลี่ยน) ให้ถือว่าช่วงจองสิ้นสุดที่ ∞ ไม่ใช่ `returnDueAt` — ไม่งั้นระบบจะคิดว่าของว่างทั้งที่ของยังอยู่ข้างนอก (ใช้ทั้งตอนลด stock และตอน approve)

### Seed data
- Customer 2, Staff 2, Admin 1 + อุปกรณ์ตัวอย่าง + Event ตัวอย่างหลายสถานะ
- `backend/src/db/seed.ts` รันด้วย `npm run db:seed` (**ล้างข้อมูลทุกตารางก่อน**, ไม่รันเมื่อ `NODE_ENV=production`); บัญชี `customer1|customer2|staff1|staff2|admin@crowdsafe.test` รหัส `Password123!`
- สินค้า 20 ชิ้น (active, 2 หน้า) + 1 ชิ้นที่ลบแล้ว; Event 6 งาน (APPROVED, PREPARING, DEPLOYED, OVERDUE, SUBMITTED, DRAFT ที่ใช้สินค้าที่ลบแล้ว) วันที่คำนวณจากวันนี้ — ตั้งใจให้ CCTV Kit มีผลรวม 7 แต่ peak 4 และ PPE Camera ถูก OVERDUE ถือไว้ 4

## Tech Stack
- **Frontend**: Next.js (App Router) + TypeScript + Tailwind + shadcn/ui + React Hook Form + Zod
  - Next.js **16.5.1**, React 19.3, Tailwind 4, TypeScript 6, ESLint (`eslint-config-next` + prettier) + Prettier แบบเดียวกับ backend (+ `prettier-plugin-tailwindcss`); `src/` + alias `@/*`
  - ⚠️ Next 16 ต่างจากที่ AI รู้จักหลายจุด → **อ่านเอกสารที่มากับแพ็กเกจใน `frontend/node_modules/next/dist/docs/` ก่อนเขียนโค้ด** (ตาม `frontend/AGENTS.md` ซึ่ง `next dev` สร้างกลับมาเองถ้าลบ)
  - `cacheComponents` + `partialPrefetching` เปิดอยู่ (ค่าเริ่มต้นของ create-next-app และจะเป็นค่าเริ่มต้นทุกโปรเจคใน Next รุ่น major ถัดไป): ข้อมูล dynamic เป็นค่าเริ่มต้น จะ cache ต้องใส่ `'use cache'` เอง
  - `middleware.ts` เปลี่ยนชื่อเป็น **`proxy.ts`** ใน Next 16
  - typecheck = `next typegen && tsc --noEmit` (type ของ route เช่น `LayoutProps<'/'>` สร้างโดย Next)
  - **FE เรียก BE ผ่าน Next.js rewrites** (`/api/:path*` → `BACKEND_URL`) ไม่เรียก Express ตรง → เบราว์เซอร์เห็น origin เดียว cookie เป็น first-party ทั้งบนเครื่องและตอน deploy (Vercel ≠ Render คนละ site); ไม่ใช่ BFF เต็ม — ไม่มี route handler ซ้ำต่อ endpoint
- **Backend**: Express + TypeScript + Prisma ORM 7 (ใช้รุ่น stable 7.x ห้ามใช้ 8 RC)
  - ⚠️ npm tag `latest` ของ Prisma ชี้ไปที่ 8.0.0-rc แล้ว → **ต้องระบุ `@7` ทุกครั้งที่ install**: `npm install @prisma/client@7 @prisma/adapter-pg@7` และ `npm install -D prisma@7` ห้ามพิมพ์ `npm install prisma` เฉยๆ; ใน package.json ใช้ `"^7.x.x"`
  - Prisma 8 เขียนใหม่ทั้งหมด (contract.prisma, `@prisma/orm-postgres`, query คนละแบบ) — schema และโค้ดในโปรเจคนี้เป็นแบบ Prisma 7
  - เอกสารบน prisma.io ตอนนี้แสดง Prisma 8 เป็นค่าเริ่มต้น เวลาค้นวิธีใช้ให้ดูเอกสารของ v7
  - Prisma 7 ต่างจากรุ่นเก่า: generator `provider = "prisma-client"` + `output` บังคับ (client อยู่ที่ `src/generated/prisma` → ใส่ใน .gitignore); URL ของ DB อยู่ใน `prisma.config.ts` ไม่ใช่ใน schema; ต้องใช้ driver adapter `@prisma/adapter-pg`; seed ตั้งใน `prisma.config.ts`
  - import client จาก `src/lib/prisma.ts` (instance เดียวทั้งแอป)
  - ⚠️ Prisma 7: `prisma migrate dev` **ไม่รัน `generate` ให้แล้ว** → หลัง `npm run db:migrate` ต้องรัน `npm run db:generate` ทุกครั้ง ไม่งั้น client ไม่รู้จักตาราง/คอลัมน์ใหม่ (typecheck จะฟ้องเมื่อมีโค้ดใช้)
  - referential actions: Event→User (ลูกค้า) Restrict, Event→User (คนรับผิดชอบ) SetNull, EventProductItem→Event Cascade, EventProductItem→Product Restrict (ใช้ soft delete), History→Event Cascade, History→User SetNull
- **Database**: PostgreSQL 18 (image `postgres:18` ไม่ใช้ `latest`/alpine — ตรงกับค่าเริ่มต้นของ Neon, มี `uuidv7()` ในตัว) (เลือก PostgreSQL เพราะข้อมูลเป็น relational, ต้องการ transaction สำหรับ stock และมี range type/exclusion constraint สำหรับเช็ควันทับกัน)
- **Infra**: Docker Compose (api + db) สำหรับ dev; deploy FE บน Vercel, BE บน Render/Railway, DB บน Neon/Supabase
- **อื่นๆ**: Swagger API docs, unit test logic การจอง, seed data ครบ 3 role

## Auth Design
- Express สร้าง JWT แล้วส่ง `Set-Cookie` เป็น httpOnly cookie (FE ไม่แตะ token เลย)
- Cookie options: `httpOnly: true`, `secure: true`, `sameSite: "lax"` (ถ้า FE/BE คนละโดเมนอาจต้องใช้ `"none"` + `secure`)
- JWT payload: `{ userId, role }` — ห้ามใส่ข้อมูลลับ
- FE เรียก API แบบ same-origin ผ่าน Next rewrites → browser แนบ cookie ให้เอง (ไม่ต้อง `credentials: "include"`); CORS ใน Express (`credentials: true` + `CORS_ORIGIN`) ยังเก็บไว้สำหรับกรณีเรียกตรง
- เหตุผล: httpOnly กัน XSS ขโมย token, SameSite กัน CSRF
- ถ้า cookie ข้ามโดเมนมีปัญหาตอน deploy → พิจารณา BFF pattern (Next.js Route Handler เป็นตัวกลางถือ cookie)
- ห้ามใช้ `dangerouslySetInnerHTML` กับ input ของผู้ใช้; validate input ฝั่ง BE ด้วย Zod

## Data Model (✅ ตรวจแล้ว)
- **แหล่งความจริงคือ `backend/prisma/schema.prisma`** — ถ้าแก้ DB ให้แก้ที่นี่ก่อน แล้วอัปเดต `docs/schema.dbml` ให้ตรงกัน (`docs/schema.dbml` มีไว้ดู diagram บน dbdiagram.io และใส่ README)
ชื่อใน DB เป็น snake_case พหูพจน์; ใน Prisma ใช้ camelCase แล้ว map ด้วย `@map` / `@@map`
- **users**: id, email (unique), name, password_hash, role (user_role: CUSTOMER | STAFF | ADMIN, default CUSTOMER), created_at, updated_at
- **products**: id, name, total_stock, unit_price decimal(12,2), is_active (soft delete), image_url, created_at, updated_at
- **events**: id, customer_id (FK → users), assigned_staff_id (FK → users, null ได้ = ยังไม่มีคนรับ), name, location (text ช่องเดียว), start_at, end_at, prepare_start_at, return_due_at, attendees, budget decimal(12,2), status (event_status, default DRAFT), reject_reason, created_at, updated_at
  - index: customer_id, assigned_staff_id, (status, prepare_start_at, return_due_at) สำหรับ query เช็คของว่าง
- **event_product_items** (junction table Event ↔ Product แบบ N:M): id, event_id (FK), product_id (FK), quantity, product_name (snapshot), unit_price (snapshot), created_at
  - unique (event_id, product_id) กันสินค้าซ้ำในงานเดียว; index product_id
- **event_status_histories**: id, event_id (FK), from_status (null = ตอนสร้าง), to_status, changed_by_id (FK → users, null = SYSTEM/cron), note, created_at; index event_id
- **refresh_tokens**: id, user_id (FK → users, Cascade), token_hash char(64) unique (SHA-256 ของ token — ไม่เก็บ token จริง), expires_at, revoked_at (null = ยังใช้ได้), created_at; index user_id
  - 1 แถว = 1 token; login หลายเครื่อง = หลายแถว; **ไม่มี family_id** (ตัดสินใจแล้ว): ถ้าพบ token ที่ revoke แล้วถูกใช้ซ้ำ → revoke ทุก token ของ user นั้น (login ใหม่ทุกเครื่อง)

Relationships: users 1:N events (ในฐานะลูกค้า), users 0..1:N events (ในฐานะคนรับผิดชอบ — Prisma ต้องตั้งชื่อ relation "EventCustomer" / "EventAssignedStaff"), events 1:N event_product_items, products 1:N event_product_items, events 1:N event_status_histories, users 0..1:N event_status_histories

การตัดสินใจด้านชนิดข้อมูล:
- **ID ทุกตาราง (และ FK) ใช้ UUID v7** ชนิด `uuid` ของ PostgreSQL — Prisma: `String @id @default(uuid(7)) @db.Uuid`
  - เหตุผล: เดาไม่ได้ (กัน enumeration/IDOR และไม่เผยจำนวนข้อมูล) แต่ยังเรียงตามเวลาได้ จึงไม่ทำให้ B-tree index กระจายเหมือน UUID v4
  - UUID ไม่ใช่ตัวป้องกันหลัก: ทุก endpoint ต้องเช็คสิทธิ์ความเป็นเจ้าของเสมอ (เช่น Customer ดูได้เฉพาะ Event ที่ customerId ตรงกับตัวเอง)
  - ค่า default สร้างโดย Prisma Client ไม่ใช่ DB → insert ผ่าน raw SQL ต้องใส่ id เอง
  - raw SQL ที่ส่ง array ของ id ต้อง cast: `WHERE id = ANY(${ids}::uuid[])`
  - validate รูปแบบ UUID ของ path param ด้วย Zod (`z.uuid()`) ก่อน query
- เงินใช้ decimal(12,2) เสมอ ห้ามใช้ float (Prisma คืนค่าเป็น Decimal object และเป็น string ใน JSON)
- **เงินใน API ส่งเป็น string ทศนิยม** เช่น `"1500.10"` ทั้งขาเข้าและขาออก (JSON ไม่มีชนิด decimal, number ของ JS เป็น float) — ขาเข้า validate ด้วย Zod `z.string().regex(/^\d{1,10}(\.\d{1,2})?$/)` แล้วส่ง string ให้ Prisma ได้เลย
- **backend เป็นคนคำนวณยอดเงิน** (`lineTotal` ต่อรายการ, `totalCost` ต่องาน) แล้วส่งให้ FE; FE แปลงเป็น number เพื่อแสดงผล (`Intl.NumberFormat`) และ preview ระหว่างกรอกฟอร์มเท่านั้น
- เวลาใช้ timestamptz (เก็บเป็น UTC)
- validate ค่าที่ DB ไม่ได้เช็ค (quantity > 0, end_at > start_at, prepare_start_at ≤ start_at, return_due_at ≥ end_at) ด้วย Zod ใน backend

## หน้าจอและ Route (Next.js)
แยก route ตาม role แต่ใช้ component ร่วมกัน (`<EventTable>`, `<EventStatusBadge>`, `<EventDetail>`, `<EventActions>`, `<EventForm>`)
- ป้องกันสิทธิ์ตาม prefix: `/my-events/*` = CUSTOMER, `/manage/*` = STAFF หรือ ADMIN, `/admin/*` = ADMIN — กฎอยู่ที่เดียวใน `features/auth/paths.ts` (`canAccess`, `homePathFor`, `isGuestOnlyPath`, `safeNextPath`) **เพื่อ UX เท่านั้น backend เช็คจริงเสมอ**
  - `src/proxy.ts` (ชื่อใหม่ของ `middleware.ts`): decode (ไม่ verify) role จาก cookie `access_token` → redirect `/403`, `/` → หน้าหลัก, `/login` ตอน login อยู่ → หน้าหลัก; ไม่มี access cookie → ปล่อยผ่าน (มองไม่เห็น refresh cookie)
  - `AuthGate` (client, ใน `(app)/layout.tsx` ครอบด้วย `<Suspense>`): `useMe()` → refresh ได้, role ไม่ตรง → `/403`; **render `{children}` เสมอ** (cacheComponents ต้อง render ทุก segment เพื่อตรวจ instant navigation — guard ที่ซ่อน children = error "dropped segment")
  - **AuthGate เป็นที่เดียวที่ตัดสินว่าไปไหน**: `useMe` ได้ 401 → `redirectToLogin()` (`features/auth/session.ts`, full reload ไป `/login?next=...`); role ไม่ตรง → `/403`
  - 401 จาก query/mutation อื่น → `QueryCache`/`MutationCache.onError` ใน `app/providers.tsx` แค่ **invalidate `authKeys.me`** ให้ AuthGate ตรวจ session ใหม่ (ข้าม 401 ของ `me` เอง ไม่งั้นวนลูป)
  - หลัง login ไปที่ `safeNextPath(next)` (กัน open redirect: เช็คผลหลัง parse ด้วย `new URL`)
  - logout / session หมดอายุใช้ `window.location` (full reload) ไม่ใช้ router เพื่อล้าง cache และหน้าที่ `<Activity>` เก็บไว้
- หลัง login: Customer → `/my-events`, Staff/Admin → `/manage/events`
- หน้ารายละเอียด Event: `<EventActions>` แสดงปุ่มตาม `allowedActions` ที่ backend ส่งมา (FE ไม่เขียนกฎซ้ำ)
- `<EventForm>` ใช้ทั้งสร้างและแก้ไข (Customer เท่านั้น); Staff ปรับวันเตรียม/วันคืนผ่าน dialog ในหน้ารายละเอียด

| Route | ใคร | หน้า |
|---|---|---|
| `/login`, `/register` | ทุกคน | |
| `/my-events` | C | รายการงานของฉัน + ปุ่มสร้างงาน |
| `/my-events/new` | C | สร้างงาน |
| `/my-events/[id]` | C (เจ้าของ) | รายละเอียด + ส่ง/ยกเลิก/ลบ draft |
| `/my-events/[id]/edit` | C (เจ้าของ) | แก้ไข (DRAFT, SUBMITTED, REJECTED) |
| `/manage/events` | S, A | คิวงาน + filter สถานะ / คนรับผิดชอบ (ฉัน, ยังไม่มีคนรับ, รายคน) / ช่วงวัน / ค้นหา |
| `/manage/events/[id]` | S, A | รายละเอียด + ปุ่มเปลี่ยนสถานะ + dialog ปรับวัน + (A) เปลี่ยนคนรับผิดชอบ |
| `/admin/products` | A | รายการสินค้า |
| `/admin/products/new` | A | เพิ่มสินค้า |
| `/admin/products/[id]` | A | รายละเอียด + งานที่จองสินค้านี้อยู่ |
| `/admin/products/[id]/edit` | A | แก้ไขสินค้า |
| `/403`, `/404` | ทุกคน | ไม่มีสิทธิ์ / ไม่พบ |

## API
ฉบับเต็มอยู่ใน **`docs/api-endpoints.md`** (conventions, status codes, endpoint ทั้งหมด, state machine ของ actions)
- Event actions เป็น endpoint แยกตาม action: `POST /events/:id/{submit|cancel|start-review|approve|reject|prepare|deploy|await-return|mark-overdue|return}` ทุกตัวเรียก `transitionStatus`
- `GET /events` สำหรับ Customer: backend บังคับ `customerId = ตัวเอง` เสมอ; Event ของคนอื่นตอบ 404
- 409 = ขัดกับสถานะปัจจุบัน (ของไม่พอ, เปลี่ยนสถานะไม่ได้, มีคนเปลี่ยนไปก่อน, ลบสินค้าที่ถูกใช้)

## โครงสร้าง Repo
Monorepo:
```
/frontend   # Next.js
/backend    # Express + Prisma
/docs       # schema.dbml (ใช้ดู diagram / ใส่ README), api-endpoints.md, notes.md (เหตุผลเบื้องหลังโค้ด)
docker-compose.yml
CLAUDE.md
```

## Backend Architecture (ตกลงแล้ว)
Layered + แบ่งโฟลเดอร์ตามฟีเจอร์ — request ไหลแบบนี้:
```
global middleware → route → auth → requireRole → validate(zod) → controller → service → domain → prisma
error จากทุกชั้น → middlewares/error-handler.ts → { error: { code, message, details? } }
```
| ชั้น | ทำ | ห้ามทำ |
|---|---|---|
| route (`*.routes.ts`) | ผูก path + middleware + controller | logic |
| controller | อ่านค่าที่ validate แล้ว, เรียก service, เลือก status, map เป็น DTO | query DB, กฎธุรกิจ |
| service | กฎธุรกิจ, transaction, เช็ค ownership/assignee, throw `AppError` | แตะ `req`/`res` (cron ต้องเรียกได้) |
| domain (`modules/events/domain/`) | pure function: state machine, ของว่าง, คำนวณวัน — unit test ได้ไม่ต้องมี DB | import prisma/express |

```
backend/src/
├─ app.ts (ตั้งค่า app) · server.ts (listen, shutdown, cron) · routes.ts (รวม router ใต้ /api)
├─ config/env.ts      อ่าน env ผ่าน Zod ที่เดียว — ห้ามใช้ process.env ที่อื่น
├─ lib/               prisma.ts, logger, jwt, password
├─ errors/app-error.ts  AppError + badRequest/unauthorized/forbidden/notFound/conflict
├─ middlewares/       error-handler, not-found, auth, require-role, validate, rate-limit
├─ modules/<feature>/ <feature>.{routes,controller,service,schemas,dto}.ts (service ใหญ่แยกได้เป็น <feature>.<หน้าที่>.service.ts)
├─ jobs/              cron (เรียก service เดียวกับปุ่ม manual)
└─ generated/prisma   (gitignored)
```
- error-handler แปลง: `AppError` → status ของมัน, `ZodError` → 400 `VALIDATION_ERROR`, Prisma P2002 → 409, P2025 → 404, body-parser 4xx → ส่งต่อ, อื่นๆ → 500 (ไม่เผยรายละเอียด)
- service รับ `db = prisma` เป็นพารามิเตอร์ → ใช้ได้ทั้งเดี่ยวและใน `prisma.$transaction`
- Express 5: `req.query` อ่านอย่างเดียว → validate middleware เก็บค่าที่ parse แล้วไว้ที่ `req.validated` (type ประกาศใน `src/types/express.d.ts`); async error ไม่ต้อง try/catch
- Validation: schema ต่อ endpoint เป็น object `{ body?, params?, query? }` ใน `<feature>.schemas.ts` → route ใส่ `validate(schema)` **เสมอ** (เป็น middleware เพื่อให้ input ผิดไม่ถึง controller เลย) และ controller อ่านด้วย `getValidated(req, schema)` เท่านั้น — ห้ามอ่าน `req.body`/`req.query` ดิบ (ยังไม่ trim/lowercase/แปลงชนิด); ลืมใส่ `validate()` → `getValidated` throw ทันที
- Auth: route ที่ต้อง login ใส่ `auth` (+ `requireRole(UserRole.STAFF, ...)` ถ้าจำกัด role) → controller อ่านผู้ใช้ด้วย `getAuthUser(req)` (`{ userId, role }`) เท่านั้น — ลืมใส่ `auth` → throw ทันที; ownership/assignee เช็คใน service
  - router ที่**ทุกเส้น**ต้อง login (products, events): ใส่ `router.use(auth)` เป็นบรรทัดแรกในไฟล์ `*.routes.ts` ของฟีเจอร์ (ไม่ใส่ตอน mount ใน `routes.ts` — เปิดไฟล์ฟีเจอร์แล้วต้องเห็นว่าป้องกันอยู่) แล้ว `requireRole` ใส่รายเส้น; ป้องกันเฉพาะเส้นที่ประกาศ**หลัง** `use` → เส้น public ต้องอยู่ก่อน
  - router ที่ปนกันระหว่าง public กับต้อง login (auth) ใส่ `auth` รายเส้น
- Enum: ใช้ enum ที่ Prisma generate (`UserRole.CUSTOMER`, `EventStatus.APPROVED`) import จาก `generated/prisma/client.js` — ห้ามพิมพ์สตริงเองหรือสร้าง enum ซ้ำ
- User ใน response: ผ่าน `toUserDto` เสมอ; Prisma client ตั้ง global `omit: { user: { passwordHash: true } }` → query ไหนต้องใช้ hash (login) ให้ขอเองด้วย `omit: { passwordHash: false }`
- Logging: ใช้ `req.log` ใน handler (มี request id) หรือ `logger` จาก `lib/logger.ts` — ห้ามใช้ `console.log` (ยกเว้น `config/env.ts` ที่รันก่อน logger)
- List แบบแบ่งหน้า: spread `paginationQuery` (`lib/pagination.ts`) ลงใน query schema แล้วใช้ `toSkipTake(query)` ใน service; controller ส่ง `{ data, meta: { page, pageSize, total } }`; `orderBy` ต้องมี `id` ปิดท้ายเสมอ (ไม่งั้นแถวที่ค่าเท่ากันสลับข้ามหน้า)
- DTO ของข้อมูลที่ join มา: service คืนรูปที่ Prisma ให้ (ซ้อนกัน) → controller ใช้ `to<X>Dto` แบนลงและเลือก field เอง (เช่น `toProductEventDto`)
- route ที่เป็น path ตายตัว (`/products/availability`) ต้องประกาศ**ก่อน** `/:id` ไม่งั้น `/:id` จับไปก่อน
- Global middleware ตามลำดับ: requestLogger (pino-http + X-Request-Id) → helmet → cors (credentials, origin = `CORS_ORIGIN`) → `apiLimiter` (300/นาที/IP ใต้ `/api` ยกเว้น `/health`; ต้องอยู่หลัง cors) → express.json (100kb) → cookieParser; production ตั้ง `trust proxy = 1`
- Rate limit เฉพาะ endpoint: สร้างใน `middlewares/rate-limit.ts` ด้วย `createLimiter` แล้ววางใน route **ก่อน** `validate()`
- Code style: TypeScript 6 (typescript-eslint ยังไม่รองรับ TS 7), ESLint type-checked + Prettier (single quote, ไม่มี `;`) — รัน `npm run lint`, `npm run typecheck`, `npm run format`, `npm test` ก่อน commit
- Test: Vitest 5 (`npm test`) — `*.test.ts` วางข้างไฟล์; unit test เน้น domain (pure function ไม่ต้องมี DB); `tsconfig.build.json` ตัดไฟล์ test ออกจาก `dist` (typecheck/lint ยังครอบไฟล์ test)
- Domain สถานะ: `modules/events/domain/status-machine.ts` — ตาราง `RULES` (action → from, to, who, notBefore, notAfter) ตัวเดียวใช้ทั้ง `allowedActions` (ปุ่มบน FE) และ `checkAction` (ก่อนเปลี่ยนจริง) → คืนเหตุผล `FORBIDDEN` (403) / `WRONG_STATUS` / `TOO_EARLY` / `TOO_LATE` (409) ให้ service แปลงเป็น `AppError`; เช็ค who ก่อน status; role ต้องตรงด้วยไม่ใช่แค่ id
- Service ของ events แยกตามหน้าที่ (ทุกไฟล์เป็นชั้น service ชื่อลงท้าย `.service.ts`): `events.service.ts` (อ่าน, CRUD ของลูกค้า, `visibleTo`, `assertAllowed`, `lockVisibleEvent`) · `events.transitions.service.ts` (เปลี่ยนสถานะ) · `events.staff.service.ts` (ปรับวัน, เปลี่ยนคนรับผิดชอบ — ไม่เปลี่ยนสถานะ แต่บันทึก history พร้อม note) · `events.stock.service.ts` (`lockProducts`, `findShortages` ใช้ร่วมกัน)
- เปลี่ยนสถานะ: `modules/events/events.transitions.service.ts` — **ทุก action (รวม cron) เรียก `transitionStatus(id, action, actor, { data, note, hook })`** (state machine → `UPDATE ... WHERE status, assignee` → อ่านแถวใหม่ใต้ล็อก → hook → history); ใหม่ใน Step 5 = เพิ่ม function ที่ส่ง hook ของตัวเอง ไม่เขียน UPDATE สถานะเอง
- Domain วันที่: `modules/events/domain/schedule.ts` — `planSchedule` (งานใหม่), `reschedule` (ลูกค้าแก้), `prepDaysOf`; 1 วัน = 24 ชม. คงที่ (ไทยไม่มี DST)
- Domain การจอง: `modules/events/domain/reservations.ts` — export แค่ `RESERVING_STATUSES` และ `peakReserved(items, { from, to | null }, now)` ซึ่งรับแถวจาก DB (`status`, `prepareStartAt`, `returnDueAt`, `quantity`) แล้วใช้กฎทั้งหมดเอง (กรองสถานะ, ยังไม่คืน → ∞, half-open, sweep line) → ผู้เรียกข้ามกฎไม่ได้; ข้างในใช้ epoch ms เพื่อให้แทน "ไม่มีวันจบ" ด้วย `Infinity` ได้
- import ไฟล์ในโปรเจคต้องลงท้าย `.js` (ESM + NodeNext)
- **Comment ในโค้ด: ภาษาอังกฤษ สั้น บอก "ทำไม" ไม่บอก "ทำอะไร"** — เก็บเฉพาะสิ่งที่ถ้าลบแล้วคนจะแก้ผิด (เหตุผลด้านความปลอดภัย, กับดัก, การตัดสินใจที่ดูแปลก); header ไฟล์ไม่เกิน 1–2 บรรทัด; JSDoc เฉพาะ export ที่มีเงื่อนไขดูจาก signature ไม่ออก (throw อะไร, หน่วย)
  - คำอธิบายเชิงแนวคิด/บทเรียน (ภาษาไทย) ไปไว้ที่ **`docs/notes.md`** แทน — เพิ่มหัวข้อใหม่ที่นั่นเมื่อมีเรื่องใหม่

## Frontend Architecture (ตกลงแล้ว)
**Hybrid**: Server Component ทำ shell (layout, เมนู, หัวข้อ, skeleton) — ข้อมูลของผู้ใช้ดึงฝั่ง browser ด้วย **TanStack Query** + `apiFetch`
- เหตุผล: refresh cookie มี `path=/api/auth` → ตอน render หน้าบน server ไม่ได้รับ และ Server Component ตั้ง cookie ไม่ได้ → refresh ได้เฉพาะฝั่ง browser (ไม่ย้าย refresh cookie เป็น `path=/` เพื่อให้ token อายุยาวโผล่น้อยที่สุด)
- **ไม่ใช้ Server Actions (`'use server'`)** — mutation ทั้งหมดไป Express ผ่าน `apiFetch` (ไม่มี endpoint ซ้ำ)
- `'use client'` ใส่ให้ลึกที่สุด (component ที่มี state/hook/event) ไม่ใส่ทั้ง page; `'use cache'` แทบไม่ใช้เพราะข้อมูลเป็นของแต่ละคน
- cacheComponents: อ่าน `cookies()`/`headers()`/`searchParams` นอก `<Suspense>` = build error

```
frontend/src/
├─ app/                  routing เท่านั้น (page/layout/loading/error บางที่สุด)
│  ├─ layout.tsx · providers.tsx ('use client': QueryClientProvider, Toaster)
│  ├─ (auth)/            login, register — layout การ์ดกลางจอ
│  ├─ (app)/             หน้าที่ต้อง login — layout มี header/เมนูตาม role + AuthProvider
│  │  ├─ my-events/ · manage/events/ · admin/products/
│  ├─ 403/ · not-found.tsx
├─ features/<feature>/   auth, events, products
│  ├─ api.ts             function มี type เรียก apiFetch
│  ├─ queries.ts         useQuery/useMutation + query keys + invalidate
│  ├─ schemas.ts         Zod ของฟอร์ม (ตรงกับ backend)
│  ├─ types.ts           DTO จาก backend
│  └─ components/
├─ components/ui/        shadcn (แก้ให้น้อยที่สุด) · components/layout/
├─ lib/                  api.ts (apiFetch, ApiError, single-flight refresh), query-client.ts, format.ts, utils.ts
└─ proxy.ts              redirect ตาม role แบบ optimistic (UX เท่านั้น backend เช็คจริง)
```
ชั้น: `page.tsx` → feature component → `queries.ts` → `api.ts` → `lib/api.ts` → rewrites → Express
- component ห้าม `fetch` ตรง; `lib/api.ts` ไม่รู้จักฟีเจอร์; id ที่มาจาก URL ต้อง `encodeURIComponent` ก่อนต่อ path ของ API
- `apiFetch` (`lib/api.ts`, ใช้ `fetch` ไม่ใช้ axios/ky, `import 'client-only'`) เป็นคน refresh (ไม่ใช่ TanStack Query): 401 `UNAUTHORIZED` (browser ลบ access cookie ที่หมดอายุไปแล้ว) หรือ `TOKEN_EXPIRED` → `POST /api/auth/refresh` ครั้งเดียวต่อรอบ (single-flight) แล้วยิงซ้ำ 1 ครั้ง; refresh ได้ 409 `REFRESH_CONFLICT` → ถือว่าสำเร็จแล้วยิงซ้ำ; refresh ไม่ได้ → throw 401 (ให้ผู้เรียกพาไป login)
  - คืน body ทั้งก้อน (`ApiResponse<T>` = `{ data }`, `PaginatedResponse<T>` = `{ data, meta }`) → `features/*/api.ts` แกะเอง; error ทุกแบบเป็น `ApiError` (`status`, `code`, `details`, `retryAfter`; status 0 = network error)
- UI: **shadcn/ui** (CLI แพ็กเกจ `shadcn` — **ไม่ใช่ `shadcn-ui` ที่ deprecated**; ติดตั้ง component ด้วย `npx shadcn@4 add <name>`) ฐานเป็น **Base UI** (`@base-ui/react`, preset `base-nova`) ไม่ใช่ Radix; `cn` import จาก `@/lib/utils`
  - แจ้งเตือนใช้ shadcn **`toast` (Base UI Toast)** ไม่ใช่ `sonner` (ไม่ต้องเพิ่ม `sonner` + `next-themes`); toast สำหรับผลของ action ที่ไม่มีฟอร์ม (ลบ, approve) ส่วน error ที่ผูกกับช่องแสดงใต้ช่องด้วย `setServerErrors`
- แสดงผล: `lib/format.ts` (`formatMoney` → `฿45,000.00`, `formatDateTime` / `formatDate` เวลา Asia/Bangkok) — ห้ามใช้ `toLocaleString()` เอง (ได้ timezone ของเครื่องผู้ใช้)
- **filter / หน้า / ค้นหาของ list เก็บใน URL search params** (source of truth) → Back ใช้ได้ แชร์ลิงก์ได้; component ที่อ่าน `useSearchParams` อยู่ใน `<Suspense>` ส่วน page เป็น Server Component แสดงหัวข้อ (static shell); เปลี่ยน filter → `router.push` และกลับไปหน้า 1; ปุ่มเปลี่ยนหน้าเป็น `<Link>`
- query key แบบลำดับชั้น (`productKeys.all` → `lists()` → `list(params)`) → invalidate `all` ครั้งเดียวรีเฟรชทุก list/detail; list ใช้ `placeholderData: keepPreviousData` (เปลี่ยนหน้าไม่กระพริบ)
- รูปจาก URL ที่ผู้ใช้กรอก: `<img referrerPolicy="no-referrer">` ไม่ใช้ `next/image` (ต้องเปิด `remotePatterns` ทุกโดเมน = server เราเป็น image proxy ให้ใครก็ได้)
- ฟอร์ม: React Hook Form + `zodResolver` + `<Controller>` ครอบ `<Field data-invalid>` / `<Input aria-invalid>` / `<FieldError>`; schema ใน `features/*/schemas.ts` ตรงกับ backend; submit พังให้เรียก `setServerErrors(form, error)` (`lib/form-errors.ts`: 400 → error รายช่องจาก `fieldErrors`, code ที่ผูกกับช่องส่ง `{ fieldForCode: { EMAIL_TAKEN: 'email' } }`, อื่นๆ → `errors.root.server`); `<form noValidate>`; หน้าแก้ไขส่ง PATCH เฉพาะ `dirtyFields` (`pickChanged`) กัน lost update; **cacheComponents เก็บหน้าที่ออกไปด้วย `<Activity>` (state ไม่หาย)** → ฟอร์มที่ submit แล้ว `router.push` ต้อง reset ใน cleanup ของ `useLayoutEffect` หลัง save สำเร็จ (ดู `ProductForm`, notes.md หัวข้อ 34)
- หลัง mutation: ใช้ `invalidateQueries` เป็นหลัก; `setQueryData` เฉพาะเมื่อ response มีข้อมูลรูปเดียวกับ query ครบ (login/register → `authKeys.me`)
- ข้อความบน UI เป็นภาษาอังกฤษ (ตรงกับ message จาก backend)
- TanStack Query: `QueryClient` ตัวเดียวใน browser / ใหม่ทุก server render (`app/providers.tsx`); retry เฉพาะ network/5xx; query key อยู่ใน `features/*/queries.ts` (เช่น `authKeys.me`); ผู้ใช้ปัจจุบันใช้ `useMe()` เท่านั้น
- Enum ฝั่ง FE: object `as const` + type คนละชื่อ เช่น `UserRole.CUSTOMER` (ค่า) / `Role` (type) ใน `features/auth/types.ts` — ไม่ใช้ TS `enum`
- `useSearchParams`/`usePathname` ต้องอยู่ใน `<Suspense>` (cacheComponents); ถ้าใช้ค่าแค่ตอน event (เช่น `?next=` ตอน submit) อ่านจาก `window.location` แทนเพื่อไม่ให้หลุดจาก static shell
- Test: **Vitest 5** (`npm test`, `npm run test:watch`; config `vitest.config.mts` ใช้ `resolve.tsconfigPaths` แทนการเขียน alias ซ้ำ) — `*.test.ts` วางข้างไฟล์ที่ทดสอบ, environment `node` (ทดสอบ logic ไม่ render component), mock `fetch` ด้วย `vi.stubGlobal` + `mockReset()` ใน `beforeEach`; เรื่อง async ใช้ deferred promise คุมลำดับ ไม่ใช้ timer รอ
- Dev tools: `.mcp.json` ที่ root มี `next-devtools-mcp` (pin version) → ต่อกับ `/_next/mcp` ของ `next dev` ใช้ `get_errors`, `get_logs`, `get_routes`, `compile_route`; ยังไม่ติดตั้ง Next skills (เอกสารที่มากับแพ็กเกจ + AGENTS.md พอ)

## แผนการทำงาน (ทำทีละฟีเจอร์แบบ vertical slice: BE → FE)
- [x] Step 0: วางแผน — user stories (Business Rules), ER diagram (`docs/schema.dbml`), `backend/prisma/schema.prisma`, หน้าจอและ route, API (`docs/api-endpoints.md`)
- Cron: ใช้ node-cron ใน Express; ถ้า deploy บน free tier ที่ server หลับได้ (เช่น Render) ให้ใช้ scheduler ภายนอก (GitHub Actions / cron-job.org) เรียก endpoint ที่ป้องกันด้วย secret แทน
- [x] Step 1: ตั้งโครง monorepo, Docker Compose Postgres, Prisma migrate
- [x] Step 2: Auth — register/login/logout + middleware; หน้า login/register, session, ป้องกันหน้าตาม role ฝั่ง FE
- [x] Step 3: Product/Stock CRUD (Admin)
- [x] Step 4: สร้าง Event + รายการอุปกรณ์ (Customer), หน้า "Event ของฉัน"
  - [x] BE-5: domain `status-machine.ts` (state machine ครบทุกสถานะ + `allowedActions`) + `schedule.ts` + unit test
  - [x] BE-6: `GET /products/availability` (ประกาศก่อน `/:id`)
  - [x] BE-7: `GET /events` (Customer บังคับ customerId = ตัวเอง) + `GET /events/:id` (lineTotal, totalCost, prepDays, history, allowedActions, ธง `productActive`)
  - [x] BE-8: `POST`/`PATCH`/`DELETE /events` — ตอนแก้ล็อกแถว Event (`FOR UPDATE`) ก่อนเช็คสถานะ กันชนกับ start-review
  - [x] BE-9: `transitionStatus` + submit (snapshot ราคา, `warnings` ถ้าของไม่พอ) / cancel
  - [x] FE-9: `features/events/` (types, api, queries) + `/my-events` (filter สถานะ + แบ่งหน้าใน URL) + `components/pagination.tsx` ใช้ร่วมกับหน้าสินค้า
  - [x] FE-10: `<EventForm>` + `/my-events/new`, `/my-events/[id]/edit` — ปุ่ม "Save draft" / "Save & submit" (= create/PATCH แล้ว `POST /submit` ต่อกัน), ของว่างจาก availability, ยอดรวมแบบ preview; datetime-local ↔ ISO ผ่าน `lib/datetime.ts` (+07:00 เสมอ)
  - [x] FE-11: `/my-events/[id]` (`<EventDetailView>` + `<EventActions>` ปุ่มตาม `allowedActions`: Edit / Submit / Cancel / Delete draft) + เหตุผลที่ถูก reject, คำเตือนสินค้าที่ถูกลบ, คำอธิบายเมื่อ submit ไม่ได้เพราะเลยวันเตรียม, history
  - [x] ตอน submit: ล็อกแถว Product ที่ใช้ (เรียงตาม id) แล้วเช็ค `isActive` ใน transaction เดียวกัน — ไม่งั้น Admin ลบสินค้า (ซึ่งเช็คว่าไม่มีงาน SUBMITTED ใช้อยู่) กับลูกค้ากด submit พร้อมกันจะผ่านทั้งคู่
- [x] Step 5: Review flow (Staff) — เปลี่ยนสถานะ, เช็คของว่างตามช่วงวัน, transaction ตอน approve, StatusHistory, unit test
  - [x] ตัดสินใจ: ตอน approve ใช้ `peakReserved(งานอื่น, ช่วงของงานนี้) + จำนวนที่ขอ ≤ stock` (แม่นกว่าผลรวม และยังไม่จองเกิน) แทน version ผลรวม
  - [x] ตัดสินใจ: เวลาคืนของตอนนี้อ่านจาก StatusHistory (`to_status = RETURNED`); เพิ่มคอลัมน์ `returned_at` เมื่อต้องให้ Staff กรอกเวลาคืนจริง (≠ เวลาที่กดบันทึก) หรือทำ dashboard คืนช้า — เติมค่าย้อนหลังจาก history ได้
  - [x] ตัดสินใจ: Staff ปรับ `prepDays` ได้ถึงก่อน PREPARING (หลังจากนั้นเริ่มเตรียมแล้ว) ส่วน `returnDueAt` ปรับได้ SUBMITTED–DEPLOYED ตาม `RULES`
  - [x] BE-10: start-review (ผู้กดเป็นคนรับผิดชอบ ถ้ายังไม่มี — Admin กดไม่ทับคนเดิม; ส่งใหม่หลัง reject ยังเป็นคนเดิม), reject (บังคับ `reason` → `rejectReason` + note ของ history), prepare, deploy, await-return, mark-overdue, return (`note?`)
  - [x] BE-11: approve — ล็อก Product (เรียง id) แล้ว `freeUnits` **ไม่นับงานตัวเอง** (UPDATE เป็น APPROVED เกิดก่อน hook) → ไม่พอ 409 `INSUFFICIENT_STOCK`
  - [x] BE-12: `PATCH /events/:id/schedule` (สถานะจองจริง → ล็อก Product + เช็คของใหม่), `PATCH /events/:id/assignee` (Admin), `GET /users/staff`; ข้อความ error ต่อ action (`ACTION_PHRASES`)
  - [x] BE-13: filter list ของ Staff (`assignee=me|unassigned|<id>`, `from`/`to` = วันงานทับช่วง, `q` ชื่องาน/สถานที่/ชื่อลูกค้า) + แถวมี `customer`, `assignedStaff`
  - [x] FE-12: `/manage/events` คิวงาน — filter สถานะ / คนรับผิดชอบ (ฉัน, ยังไม่มีคนรับ, รายคนจาก `useStaff`) / ช่วงวัน (`<input type="date">` วันไทย นับรวมวันสุดท้าย → `bangkokDateToIso`) / ค้นหา ทั้งหมดใน URL; `<EventTable>` ใช้ร่วมกับ `/my-events` (`staffView` เพิ่มคอลัมน์ลูกค้า + คนรับผิดชอบ)
  - [x] FE-13: `/manage/events/[id]` — `EventDetailView` ร่วมกับลูกค้าด้วย `view: 'customer' | 'staff'` (string เพราะ Server Component ส่ง function ให้ Client ไม่ได้); `staff-event-actions.tsx`: ปุ่มตาม `allowedActions` + dialog reject (บังคับเหตุผล) / return (note) / ปรับวัน (RHF ส่งเฉพาะช่องที่แก้) + `AssignControl` (Admin); 409 `INSUFFICIENT_STOCK` แสดงรายการที่ขาดด้วย `describeShortage`; ชื่องานในหน้าสินค้า Admin ลิงก์มาหน้านี้
- [ ] Step 6: Seed data, README (พร้อมบัญชีทดลองและ ER diagram), deploy, ฟีเจอร์เสริม
  - [ ] BE-14 (ย้ายมาจาก Step 5): cron ด้วย `node-cron@4.6.0` — status sweep (DEPLOYED เลย `endAt` → AWAITING_RETURN, AWAITING_RETURN เลย `returnDueAt` → OVERDUE) ผ่าน `transitionStatus` ด้วย `SYSTEM_ACTOR` + endpoint `/internal/cron/status-sweep` (secret) สำหรับ free tier ที่ server หลับ — ไม่ทำก็ไม่กระทบการจอง (`peakReserved` นับของที่ยังไม่คืนถึง ∞ อยู่แล้ว) Staff กดเองได้
  - [ ] TODO (ทำพร้อมโครง cron): job ลบ refresh token ที่หมดอายุวันละครั้ง `DELETE FROM refresh_tokens WHERE expires_at < now()` — **ห้ามลบแถวที่ revoke แล้วแต่ยังไม่หมดอายุ** (เป็นหลักฐานสำหรับ reuse detection; ไม่ลบตอน logout ด้วยเหตุผลเดียวกัน)
  - [ ] TODO (deploy): ตั้ง env `BACKEND_URL` ของ FE **ก่อน build** (rewrites ถูกคำนวณตอน build; ถ้าไม่ตั้งจะชี้ `localhost:4000` แล้ว `/api/*` ได้ 500)
  - [ ] TODO (deploy): request ผ่าน proxy 2 ชั้น (Vercel rewrites + Render) → ตั้ง `trust proxy` = 2 แล้วเช็คว่า `req.ip` เป็น IP จริงของผู้ใช้ (rate limit ขึ้นกับค่านี้)

## แนวทางการทำงานกับ Claude
- ผู้ใช้กำลังเรียนรู้ไปด้วย: อธิบายแนวคิดเป็นภาษาไทยเมื่อเจอเรื่องใหม่ (เคยอธิบายไปแล้ว: JWT, httpOnly cookie, XSS, CSRF, BFF, ER diagram + crow's foot, junction table, 1NF, transaction, race condition, `SELECT ... FOR UPDATE`, deadlock, SQL injection กับ `$queryRaw`, index แบบเดี่ยว/แบบคู่ + leftmost prefix, decimal vs float, เงินเป็น string ใน JSON, UUID v7 vs v4 + IDOR, Prisma relation/`@map`/`@updatedAt`, onDelete ทั้ง 5 แบบ, soft delete)
- ชี้จุดที่มักโดนถามตอนสัมภาษณ์เมื่อเกี่ยวข้อง
- commit ทีละเรื่องด้วย message ที่ชัดเจน
- อัปเดต checklist ในไฟล์นี้เมื่อจบแต่ละ Step
