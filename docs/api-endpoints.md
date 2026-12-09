# CrowdSafe — API Endpoints

Base URL: `/api` · Auth: JWT ใน httpOnly cookie · Validation: Zod ทุก endpoint

## ข้อตกลงร่วม (Conventions)

| เรื่อง | ข้อตกลง |
|---|---|
| ID | UUID v7 — path param ที่ไม่ใช่ UUID ตอบ 400 |
| วันเวลา | ISO 8601 (UTC) เช่น `2026-12-10T02:00:00.000Z` |
| เงิน | ส่งเป็น string เช่น `"1500.00"` (มาจาก Prisma Decimal) |
| รายการแบบแบ่งหน้า | `?page=1&pageSize=20` → `{ "data": [...], "meta": { "page", "pageSize", "total" } }` |
| Error | `{ "error": { "code": "INSUFFICIENT_STOCK", "message": "...", "details": {...} } }` |

| Status code | ใช้เมื่อ |
|---|---|
| 200 / 201 / 204 | สำเร็จ / สร้างแล้ว / สำเร็จแต่ไม่มี body |
| 400 | input ไม่ผ่าน Zod |
| 401 | ยังไม่ login หรือ token หมดอายุ |
| 403 | login แล้วแต่ไม่มีสิทธิ์ |
| 404 | ไม่เจอ **หรือไม่ใช่ของคุณ** (Customer ขอ Event ของคนอื่น → 404 ไม่บอกว่ามีอยู่จริง) |
| 409 | ขัดกับสถานะปัจจุบัน: ของไม่พอ, เปลี่ยนสถานะไม่ได้, มีคนเปลี่ยนไปก่อนแล้ว, ลบสินค้าที่ยังถูกใช้ |
| 429 | เรียกถี่เกินกำหนด (`TOO_MANY_REQUESTS`) — ดู header `Retry-After` (วินาที) |

Role ย่อ: **C** = Customer, **S** = Staff, **A** = Admin

---

## Auth

| Method | Path | ใคร | คำอธิบาย |
|---|---|---|---|
| POST | `/auth/register` | ทุกคน | สมัครเป็น Customer เท่านั้น (role ไม่รับจาก body) → 201; email ซ้ำ → 409 `EMAIL_TAKEN` |
| POST | `/auth/login` | ทุกคน | ตรวจรหัสผ่าน → `Set-Cookie` `access_token` (path `/`, 15 นาที) + `refresh_token` (path `/api/auth`, 7 วัน); ผิด → 401 `INVALID_CREDENTIALS` (ข้อความเดียวกันทุกกรณี) |
| POST | `/auth/refresh` | มี cookie `refresh_token` | rotate → cookie คู่ใหม่ + `{ data: user }`; ใช้ไม่ได้ → 401 `INVALID_REFRESH_TOKEN` (ลบ cookie); refresh ชนกับแท็บอื่น → 409 `REFRESH_CONFLICT` (ไม่แตะ cookie → ส่ง request เดิมซ้ำ) |
| POST | `/auth/logout` | ทุกคน (ไม่ต้องมี access token ที่ใช้ได้) | revoke refresh token ของเครื่องนี้ + ล้าง cookie → 204 (idempotent) |
| GET | `/auth/me` | login แล้ว | ข้อมูลผู้ใช้ปัจจุบันจาก DB `{ id, name, email, role }`; บัญชีถูกลบ → 401 |

**Rate limit (ต่อ IP):** ทุก endpoint ใต้ `/api` (ยกเว้น `/health`) 300 ครั้ง / นาที และซ้อนด้วย login 10 ครั้งที่ไม่สำเร็จ / 15 นาที · register 5 ครั้ง / ชั่วโมง · refresh 60 ครั้ง / 15 นาที → เกิน = 429

**401 จาก endpoint ที่ต้อง login** (middleware `auth`): `UNAUTHORIZED` = ไม่มี token (รวมกรณี browser ลบ cookie ที่หมดอายุแล้ว), `TOKEN_EXPIRED` = หมดอายุ → ทั้งสองกรณี FE เรียก `/auth/refresh` แล้วส่ง request เดิมซ้ำ, `INVALID_TOKEN` = token ไม่ถูกต้อง → ไปหน้า login

## Users

| Method | Path | ใคร | คำอธิบาย |
|---|---|---|---|
| GET | `/users/staff` | S, A | รายชื่อ Staff + Admin (`id`, `name`, `role`; ไม่มี email) เรียงตามชื่อ สำหรับ dropdown filter และเปลี่ยนคนรับผิดชอบ |

> หน้าจัดการผู้ใช้ของ Admin ยังไม่ทำ — ใช้ seed (Customer 2, Staff 2, Admin 1)

## Products

| Method | Path | ใคร | คำอธิบาย |
|---|---|---|---|
| GET | `/products` | C, S, A | แบ่งหน้า (`pageSize` ค่าเริ่มต้น 20 สูงสุด 100) เรียงตามชื่อ + id; ค้นหาชื่อ `?q=` (ไม่สนตัวพิมพ์เล็กใหญ่); เห็นเฉพาะ `isActive = true` — A ใส่ `?includeInactive=true` ได้ (role อื่น → 403) |
| GET | `/products/availability?startAt=&endAt=&prepDays=` | C, S, A | จำนวนว่างของสินค้า active ทุกตัวสำหรับงานที่มีวันเวลานี้ — **เพื่อ UX ในฟอร์มเท่านั้น ไม่ได้รับประกันการจอง** · บังคับครบ 3 ค่า: `startAt`/`endAt` เป็น ISO 8601 ที่มี timezone (`Z` หรือ `+07:00`), `endAt > startAt`, `prepDays` 0–30 · backend คำนวณช่วงจอง (`startAt − prepDays` → `endAt + 5 วัน`) เอง · → `{ data: [{ productId, available }], meta: { from, to } }` (`meta` = ช่วงจองที่ใช้คำนวณ) เรียงตามชื่อ + id ไม่แบ่งหน้า |
| GET | `/products/:id` | A | รายละเอียด (รวมสินค้าที่ลบแล้ว เพื่อกู้คืนได้) + `events`: งานที่ใช้สินค้านี้ในสถานะ SUBMITTED–OVERDUE (ชุดเดียวกับที่ห้ามลบ) + `reservedPeak`: จำนวนที่ถูกจองพร้อมกันสูงสุดตั้งแต่ตอนนี้ = stock ต่ำสุดที่ตั้งได้ |
| POST | `/products` | A | `{ name, totalStock, unitPrice, imageUrl? }` → 201; `totalStock` เป็น number (ไม่รับ string), `unitPrice` เป็น string เงิน, `imageUrl` ต้องเป็น `https://` |
| PATCH | `/products/:id` | A | แก้บาง field (ต้องมีอย่างน้อย 1); ถ้ามี `totalStock` → transaction + `FOR UPDATE` แถวสินค้า แล้วห้ามต่ำกว่า `reservedPeak` → 409 `STOCK_BELOW_RESERVED` (`details.reservedPeak`); `imageUrl: null` = ลบรูป; **กู้คืน** = `{ "isActive": true }` (รับแค่ `true` — ปิดต้องผ่าน DELETE ที่เช็คการใช้งาน) |
| DELETE | `/products/:id` | A | soft delete (`isActive = false`) → 204 (ลบซ้ำก็ 204); transaction + `FOR UPDATE`; มี Event สถานะ SUBMITTED–OVERDUE ใช้อยู่ → 409 `PRODUCT_IN_USE` (`details.eventCount`) |

ตัวอย่าง `GET /products/:id`:
```json
{ "data": {
    "id": "…", "name": "AI CCTV Camera Kit (4 cameras + edge box)", "totalStock": 10,
    "unitPrice": "45000.00", "isActive": true, "imageUrl": null, "createdAt": "…", "updatedAt": "…",
    "reservedPeak": 4,
    "events": [
      { "id": "…", "name": "Pattaya Music Festival", "status": "DEPLOYED", "quantity": 3,
        "prepareStartAt": "…", "startAt": "…", "endAt": "…", "returnDueAt": "…" }
    ]
} }
```

## Events — ข้อมูล

| Method | Path | ใคร | คำอธิบาย |
|---|---|---|---|
| GET | `/events` | C, S, A | **C: backend บังคับ `customerId = ตัวเอง` เสมอ** (ไม่เชื่อ filter จาก FE) · **S/A เห็นทุกงานยกเว้น DRAFT** (งานร่างยังไม่ใช่คำขอ) · `status` (หลายค่าได้: `?status=A&status=B`), `page`, `pageSize` · เรียง `startAt` ล่าสุดก่อน + id · **S/A เท่านั้น**: `assignee=me\|unassigned\|<staffId>` (ลูกค้าส่งมาก็ไม่มีผล) · `from`, `to` (ISO มี timezone): งานที่วันงานทับช่วง `[from, to)` · `q`: ค้นชื่องาน/สถานที่ (S/A: + ชื่อลูกค้า) ไม่สนตัวพิมพ์ใหญ่-เล็ก · แต่ละแถว: `id, name, location, status, startAt, endAt, attendees, budget, totalCost, itemCount, customer {id, name}, assignedStaff {id, name} \| null, createdAt, updatedAt` |
| GET | `/events/:id` | C (เจ้าของ), S, A | นอกขอบเขตที่เห็นได้ (งานคนอื่น / DRAFT สำหรับ S/A) → **404** · รายละเอียด + `prepDays` + `customer` + `assignedStaff` + items (`productName`, `unitPrice`, `lineTotal`, `productActive`) + `totalCost` + `statusHistories` (`changedBy: null` = SYSTEM) + **`allowedActions`** — ยอดเงินคำนวณที่ backend; **DRAFT ใช้ชื่อ/ราคาปัจจุบัน สถานะอื่นใช้ snapshot** |
| POST | `/events` | C | สร้างเป็น DRAFT → 201 + รายละเอียดแบบ `GET /events/:id` · body: `{ name, location, startAt, endAt, prepDays, attendees, budget, items: [{ productId, quantity }] }` (ตัวเลขเป็น number ไม่รับ string, เงินเป็น string) · `endAt > startAt`; `prepDays` 0–30; **`startAt − prepDays` ต้องไม่อยู่ในอดีต** (400 ที่ช่อง `startAt`); items 1–20, quantity 1–1000, ห้ามสินค้าซ้ำ · สินค้าไม่มี/ถูกลบ → 409 `PRODUCT_UNAVAILABLE` (`details.productIds`) · backend คำนวณ `prepareStartAt = startAt − prepDays`, `returnDueAt = endAt + 5 วัน`, snapshot ชื่อ/ราคาปัจจุบัน, บันทึก history แรก (`fromStatus: null`) |
| PATCH | `/events/:id` | C (เจ้าของ) | แก้ไขได้เมื่อ DRAFT, SUBMITTED, REJECTED (สถานะอื่น → 409 `INVALID_STATUS`; ไม่ใช่เจ้าของ → 404) · **body เหมือน POST ครบทุกช่อง** (วันที่ต้องมาพร้อมกัน) · `items` แทนที่ของเดิมทั้งชุด + snapshot ราคาปัจจุบันใหม่ · `prepareStartAt = startAt − prepDays`; `returnDueAt` **เลื่อนตาม `endAt` ด้วยระยะเท่ากัน** (ไม่ทับวันที่ Staff ขยาย) · transaction + `SELECT ... FOR UPDATE` แถว Event (กันชนกับ start-review) · ไม่เปลี่ยนสถานะ (REJECTED ต้อง submit ใหม่เอง) · → 200 + รายละเอียด |
| DELETE | `/events/:id` | C (เจ้าของ) | **ลบจริงได้เฉพาะ DRAFT** (items/history ลบตาม cascade) → 204 · สถานะอื่น → 409 `INVALID_STATUS` (ให้ใช้ cancel) · ล็อกแถวเหมือน PATCH |

ตัวอย่าง `GET /events/:id` (DRAFT ที่มีสินค้าถูกลบไปแล้ว):
```json
{ "data": {
    "id": "…", "name": "Office Building Fire Drill", "location": "…", "status": "DRAFT", "rejectReason": null,
    "startAt": "…", "endAt": "…", "prepareStartAt": "…", "returnDueAt": "…", "prepDays": 1,
    "attendees": 400, "budget": "30000.00",
    "customer": { "id": "…", "name": "Pimchanok Wongsa", "email": "customer2@crowdsafe.test" },
    "assignedStaff": null,
    "items": [
      { "productId": "…", "productName": "Analog CCTV Camera (legacy)", "quantity": 4,
        "unitPrice": "3000.00", "lineTotal": "12000.00", "productActive": false }
    ],
    "totalCost": "30000.00",
    "statusHistories": [
      { "id": "…", "fromStatus": null, "toStatus": "DRAFT", "changedBy": { "id": "…", "name": "Pimchanok Wongsa" }, "note": null, "createdAt": "…" }
    ],
    "allowedActions": ["EDIT", "DELETE", "SUBMIT", "CANCEL"],
    "createdAt": "…", "updatedAt": "…"
} }
```

### `allowedActions`
backend คำนวณจาก **สถานะปัจจุบัน + role + เป็นเจ้าของ/เป็นคนรับผิดชอบหรือไม่** ด้วย state machine ตัวเดียวกับที่ใช้ตอนเปลี่ยนสถานะจริง FE แสดงปุ่มตามรายการนี้ ไม่เขียนกฎซ้ำ
```json
{ "id": "0193a5c2-...", "status": "UNDER_REVIEW", "allowedActions": ["APPROVE", "REJECT", "EDIT_SCHEDULE"] }
```

## Events — เปลี่ยนสถานะ (actions)

ทุก action เรียก service `transitionStatus(eventId, action, actor)`:
1. เช็คสิทธิ์และสถานะตาม state machine (`FORBIDDEN` → 403; `INVALID_STATUS` / `TOO_EARLY` / `TOO_LATE` → 409)
2. `UPDATE ... WHERE id = ? AND status = <สถานะเดิม> AND assigned_staff_id = <เดิม>` — อัปเดต 0 แถว = มีคนเปลี่ยนไปก่อน → 409 `STATUS_CHANGED`
3. งานเฉพาะของ action (เช่น submit เช็คสินค้า, approve เช็คของ) — throw แล้ว rollback ทั้งหมดรวมสถานะ
4. บันทึก `event_status_histories` (cron ใช้ `changedById = null`)
- ลำดับล็อก: แถว Event (โดย UPDATE ข้อ 2) ก่อน แล้วค่อยแถว Product เรียงตาม id → ไม่มี deadlock

| Method | Path | ใคร | จากสถานะ → ไป | หมายเหตุ |
|---|---|---|---|---|
| POST | `/events/:id/submit` | C (เจ้าของ) | DRAFT, REJECTED → SUBMITTED | **ทำได้จนถึง `prepareStartAt`** (เลยแล้ว → 409 `TOO_LATE` ให้แก้วันก่อน) · ล็อกแถว Product (เรียง id) แล้วเช็ค `isActive` → ถูกลบ → 409 `PRODUCT_UNAVAILABLE` (rollback ทั้งหมด) · snapshot ชื่อ/ราคาใหม่ · ล้าง `rejectReason` · ของไม่พอ**ไม่บล็อก** → `{ data, warnings: [{ productId, productName, requested, available }] }` |
| POST | `/events/:id/cancel` | C (เจ้าของ) | DRAFT, SUBMITTED, UNDER_REVIEW, REJECTED, APPROVED → CANCELLED | ถ้าเคย APPROVED ของจะถูกปล่อยคืนเอง (CANCELLED ไม่ใช่สถานะจอง) → `{ data }` |
| POST | `/events/:id/start-review` | S, A | SUBMITTED → UNDER_REVIEW | Staff: เฉพาะงานที่ยังไม่มีคนรับ หรือตัวเองรับอยู่ (คนอื่นรับแล้ว → 403) · ตั้ง `assignedStaffId = ผู้กด` **ถ้ายังไม่มีคนรับ** (Admin กดไม่ทับคนเดิม; งานที่ส่งใหม่หลัง reject ยังเป็นคนเดิม) · กดพร้อมกัน → คนหลัง 409 `STATUS_CHANGED` |
| POST | `/events/:id/approve` | S (คนรับผิดชอบ), A | UNDER_REVIEW → APPROVED | **เช็คของจริงที่เดียว**: ล็อกแถว Product (`FOR UPDATE` เรียงตาม id) แล้วทุกรายการต้อง ≤ `totalStock − peak` ของงานอื่นที่จองจริงในช่วง `prepareStartAt → returnDueAt` ของงานนี้ (ไม่นับงานตัวเอง; ของที่ยังไม่คืนนับถึง ∞) · ไม่พอ → 409 `INSUFFICIENT_STOCK` (`details.items: [{ productId, productName, requested, available }]`) และ rollback (สถานะยัง UNDER_REVIEW) |
| POST | `/events/:id/reject` | S (คนรับผิดชอบ), A | UNDER_REVIEW → REJECTED | body `{ reason }` **บังคับ** (ว่าง → 400) → เก็บใน `rejectReason` (ลูกค้าเห็น; ล้างเมื่อส่งใหม่) และ `note` ของ history |
| POST | `/events/:id/prepare` | S (คนรับผิดชอบ), A | APPROVED → PREPARING | ก่อน `prepareStartAt` → 409 `TOO_EARLY` (ของอาจยังอยู่กับงานอื่น) |
| POST | `/events/:id/deploy` | S (คนรับผิดชอบ), A | PREPARING → DEPLOYED | |
| POST | `/events/:id/await-return` | S (คนรับผิดชอบ), A | DEPLOYED → AWAITING_RETURN | ปุ่ม manual (cron ทำให้อัตโนมัติเมื่อเลย `endAt`) |
| POST | `/events/:id/mark-overdue` | S (คนรับผิดชอบ), A | AWAITING_RETURN → OVERDUE | ก่อน `returnDueAt` → 409 `TOO_EARLY` · ปุ่ม manual (cron ทำให้อัตโนมัติเมื่อเลย `returnDueAt`) |
| POST | `/events/:id/return` | S (คนรับผิดชอบ), A | AWAITING_RETURN, OVERDUE → RETURNED | body `{ note? }` (ไม่ส่ง body ก็ได้) → note ของ history |

> เลือก endpoint แยกตาม action แทน `POST /events/:id/transitions { to }` เพราะแต่ละ action มี body และกฎต่างกัน (เช่น reject ต้องมี reason) ทำให้ validate ด้วย Zod ได้ชัดเจน และอ่าน log ง่าย

## Events — งานของ Staff/Admin อื่นๆ

| Method | Path | ใคร | คำอธิบาย |
|---|---|---|---|
| PATCH | `/events/:id/schedule` | S (คนรับผิดชอบ), A | ปรับ `{ prepDays?, returnDueAt? }` (อย่างน้อย 1 ค่า) เมื่อ SUBMITTED–DEPLOYED · `prepDays` ได้ถึง APPROVED เท่านั้น (PREPARING ขึ้นไป → 409 `INVALID_STATUS`) และ `startAt − prepDays` ต้องไม่อยู่ในอดีต · `returnDueAt` ≥ `endAt` และอยู่ในอนาคต (ผิด → 400 ที่ช่องนั้น) · ล็อกแถว Event ก่อน; ถ้าอยู่ในสถานะจองจริง → ล็อก Product (เรียง id) + เช็คของในช่วงใหม่ (ไม่นับงานตัวเอง) → ไม่พอ 409 `INSUFFICIENT_STOCK` (rollback) · บันทึก history (`fromStatus = toStatus`, note เช่น "Schedule changed: return due 15 Apr 2027, 07:00") |
| PATCH | `/events/:id/assignee` | A | `{ staffId }` เปลี่ยนคนรับผิดชอบ (ต้องเป็น STAFF หรือ ADMIN ไม่งั้น 400 ที่ช่อง `staffId`) เมื่อ SUBMITTED–OVERDUE · ล็อกแถว Event · action ที่คนเดิมกดค้างอยู่จะได้ 409 `STATUS_CHANGED` (transitionStatus เช็ค assignee ด้วย) · history note "Assigned to …" |

## Internal (cron)

| Method | Path | ใคร | คำอธิบาย |
|---|---|---|---|
| POST | `/internal/cron/status-sweep` | ต้องมี header `X-Cron-Secret` | DEPLOYED ที่เลย `endAt` → AWAITING_RETURN; AWAITING_RETURN ที่เลย `returnDueAt` → OVERDUE · ให้ scheduler ภายนอกเรียกเมื่อ server หลับได้ (node-cron ในแอปเรียก service เดียวกัน) |

## Health

| Method | Path | คำอธิบาย |
|---|---|---|
| GET | `/health` | ใช้เช็คว่า server และ DB ทำงาน (สำหรับ deploy) |

---

## สิทธิ์ของ Staff (สรุป)
- Staff ทุกคนดู Event ทั้งหมดได้ และกด `start-review` งานที่ยังไม่มีคนรับได้
- action หลังจากนั้นทำได้เฉพาะ **Staff ที่รับผิดชอบงานนั้น** หรือ **Admin**
- Admin ทำได้ทุก action กับทุกงาน และเปลี่ยนคนรับผิดชอบได้

## ตัวอย่าง `POST /events`
```json
{
  "name": "Bangkok Night Run 2026",
  "location": "สวนลุมพินี กรุงเทพฯ",
  "startAt": "2026-12-20T11:00:00.000Z",
  "endAt": "2026-12-20T16:00:00.000Z",
  "prepDays": 2,
  "attendees": 3000,
  "budget": "80000.00",
  "items": [
    { "productId": "0193a5c2-0000-7000-8000-000000000001", "quantity": 6 },
    { "productId": "0193a5c2-0000-7000-8000-000000000002", "quantity": 2 }
  ]
}
```
