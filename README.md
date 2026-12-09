# CrowdSafe

Safety monitoring equipment request & deployment system.

Customers request AI CCTV kits, drones, smoke/heat sensors and PPE detection cameras for an
event. Staff review each request, approve it against real stock for the event's dates, and track
the equipment from preparation through deployment to return. Admins manage the product catalog
and stock.

> Portfolio project. The focus is correct business logic and clean structure: date-range stock
> reservation that is safe under concurrent requests, an audited status workflow, and role checks
> enforced on the server.

## Highlights

- **Date-range stock reservation, safe under concurrency.** Stock is reserved for a window
  (`prepareStartAt` → `returnDueAt`), not per day of the event. On approve, the product rows are
  locked with `SELECT ... FOR UPDATE` (ordered by id to avoid deadlocks) inside a transaction, so
  two staff approving at the same moment can never overbook.
- **Peak, not sum.** Free stock = `totalStock − peak concurrent use` over the window, computed
  with a sweep line (`domain/reservations.ts`). Equipment that is not back yet counts as reserved
  until it is returned, even past its due date.
- **State machine with audit log.** One `RULES` table drives both the server-side check and the
  buttons the UI shows (`allowedActions`), so the frontend never duplicates the rules. Every change
  goes through `transitionStatus`, uses `UPDATE ... WHERE status = <current>` (idempotent, no lost
  updates), and writes a `StatusHistory` row (who, from, to, when, note).
- **Role-based access on the server.** `auth` + `requireRole` middleware and ownership/assignee
  checks in services. A customer asking for someone else's event gets 404, not 403.
- **Secure auth.** JWT access token + rotating refresh token in httpOnly, SameSite cookies;
  refresh tokens are stored hashed (SHA-256) with reuse detection; passwords use argon2id.
- **Money and time done right.** `decimal(12,2)` sent as strings in JSON; totals computed by the
  backend; `timestamptz` in UTC; form input always interpreted as Thai time (+07:00).
- **Tested domain logic.** Pure functions (state machine, schedule, reservations) with unit tests
  that need no database.

## Tech stack

| Layer | Stack |
|---|---|
| Frontend | Next.js 16 (App Router, Cache Components) · React 19 · TypeScript · Tailwind 4 · shadcn/ui (Base UI) · TanStack Query · React Hook Form + Zod |
| Backend | Node.js 24 · Express 5 · TypeScript · Prisma ORM 7 · Zod · pino |
| Database | PostgreSQL 18 (Docker Compose for local dev) |
| Testing / tooling | Vitest · ESLint (type-checked) · Prettier |

The browser only talks to the Next.js app: `/api/*` is rewritten to Express, so cookies stay
first-party on one origin.

## Getting started

Requirements: **Node.js 24+**, **Docker** (for PostgreSQL).

```bash
# 1. Database
docker compose up -d

# 2. Backend  → http://localhost:4000
cd backend
cp .env.example .env          # set JWT_SECRET (e.g. openssl rand -base64 48)
npm install
npm run db:migrate            # apply migrations
npm run db:generate           # Prisma 7: migrate no longer runs generate
npm run db:seed               # demo data (wipes every table first)
npm run dev

# 3. Frontend → http://localhost:3000 (in another terminal)
cd frontend
cp .env.example .env
npm install
npm run dev
```

Health check: `GET http://localhost:4000/api/health`

### Demo accounts

All passwords are `Password123!`

| Email | Role | Lands on |
|---|---|---|
| `customer1@crowdsafe.test` | Customer | `/my-events` |
| `customer2@crowdsafe.test` | Customer | `/my-events` |
| `staff1@crowdsafe.test` | Staff | `/manage/events` |
| `staff2@crowdsafe.test` | Staff | `/manage/events` |
| `admin@crowdsafe.test` | Admin | `/manage/events`, `/admin/products` |

The seed creates 20 active products plus 1 deleted one, and 6 events in different statuses. Dates
are relative to the day you run the seed, so the demo never goes stale.

| Event | Status | Customer | Assigned to |
|---|---|---|---|
| Bangkok Countdown Festival | APPROVED | customer1 | staff1 |
| Chiang Mai Marathon | PREPARING | customer2 | staff2 |
| Pattaya Music Festival | DEPLOYED | customer1 | staff1 |
| Factory Safety Week | OVERDUE | customer2 | staff2 |
| Riverside Night Market | SUBMITTED | customer1 | (no one yet) |
| Office Building Fire Drill | DRAFT, uses a deleted product | customer2 | (no one yet) |

Built-in edge cases to try:

- **AI CCTV Camera Kit** is booked 3 + 4 = 7 in total, but the two windows don't overlap, so the
  peak is 4. As admin, you can lower its stock to 4 but not to 3.
- **PPE Detection Camera**: 4 units are held by an OVERDUE event. They still count as reserved.
- **Office Building Fire Drill** (customer2) warns that a product is no longer available and
  cannot be submitted until it is removed.

### Suggested demo flow

1. **customer1** → *New event* → pick dates and equipment (free stock shows per product) →
   *Save & submit*.
2. **staff1** → *Event queue* → open the new event → *Start review* (you become the assignee) →
   *Approve*. Ask for more than is free and approve returns `409 INSUFFICIENT_STOCK` with the
   shortages.
3. Try *Reject*: a reason is required, and the customer sees it and can edit and resubmit.
4. Move seeded events along (*Start preparing* only unlocks once the preparation window starts,
   so a brand-new event can't be prepared yet): **staff2** → *Chiang Mai Marathon* →
   *Mark deployed*; **staff1** → *Pattaya Music Festival* → *Mark awaiting return* →
   *Mark returned*. Each step appears in the history.
5. **admin** → *Products* → open a product to see which events reserve it, and try lowering stock
   below the peak or deleting a product in use.

## Architecture

```
frontend/  Next.js — routes per role: /my-events (C), /manage/events (S, A), /admin/products (A)
backend/   Express + Prisma — layered and grouped by feature
docs/      api-endpoints.md · schema.dbml · notes.md (design notes, in Thai)
```

Backend request flow:

```
route → auth → requireRole → validate(zod) → controller → service → domain → prisma
errors from any layer → error-handler → { error: { code, message, details? } }
```

| Layer | Responsibility |
|---|---|
| controller | read validated input, call the service, map to DTO |
| service | business rules, transactions, ownership/assignee checks (no `req`/`res`, so a cron job can call it) |
| domain | pure functions: state machine, schedule, reservations; unit-tested without a DB |

Key files:

- `backend/src/modules/events/domain/status-machine.ts`: `RULES`, `allowedActions`, `checkAction`
- `backend/src/modules/events/domain/reservations.ts`: `peakReserved` (sweep line)
- `backend/src/modules/events/events.transitions.service.ts`: `transitionStatus` and approve with row locks
- `backend/src/modules/events/events.stock.service.ts`: `lockProducts`, `findShortages`

### Event status workflow

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> SUBMITTED: submit
    SUBMITTED --> UNDER_REVIEW: start review
    UNDER_REVIEW --> APPROVED: approve (stock check + lock)
    UNDER_REVIEW --> REJECTED: reject (reason required)
    REJECTED --> SUBMITTED: edit & resubmit
    APPROVED --> PREPARING: prepare (from prepareStartAt)
    PREPARING --> DEPLOYED: deploy
    DEPLOYED --> AWAITING_RETURN: event ended
    AWAITING_RETURN --> RETURNED: return
    AWAITING_RETURN --> OVERDUE: past returnDueAt
    OVERDUE --> RETURNED: return
    DRAFT --> CANCELLED
    SUBMITTED --> CANCELLED
    UNDER_REVIEW --> CANCELLED
    REJECTED --> CANCELLED
    APPROVED --> CANCELLED
```

Statuses that hold stock: APPROVED, PREPARING, DEPLOYED, AWAITING_RETURN, OVERDUE.

## Data model

Source of truth: `backend/prisma/schema.prisma` (also `docs/schema.dbml` for
[dbdiagram.io](https://dbdiagram.io)). All IDs are UUID v7.

```mermaid
erDiagram
    users ||--o{ events : "requests (customer)"
    users |o--o{ events : "assigned staff"
    users ||--o{ refresh_tokens : has
    users |o--o{ event_status_histories : "changed by"
    events ||--|{ event_product_items : contains
    products ||--o{ event_product_items : "reserved in"
    events ||--o{ event_status_histories : "audit log"

    users {
        uuid id PK
        varchar email UK
        varchar name
        varchar password_hash
        user_role role
    }
    products {
        uuid id PK
        varchar name
        int total_stock
        decimal unit_price
        boolean is_active "soft delete"
        text image_url
    }
    events {
        uuid id PK
        uuid customer_id FK
        uuid assigned_staff_id FK "nullable"
        varchar name
        text location
        timestamptz start_at
        timestamptz end_at
        timestamptz prepare_start_at "reservation start"
        timestamptz return_due_at "reservation end"
        int attendees
        decimal budget
        event_status status
        text reject_reason
    }
    event_product_items {
        uuid id PK
        uuid event_id FK
        uuid product_id FK
        int quantity
        varchar product_name "snapshot at submit"
        decimal unit_price "snapshot at submit"
    }
    event_status_histories {
        uuid id PK
        uuid event_id FK
        event_status from_status
        event_status to_status
        uuid changed_by_id FK "null = system"
        text note
    }
    refresh_tokens {
        uuid id PK
        uuid user_id FK
        char token_hash UK "SHA-256"
        timestamptz expires_at
        timestamptz revoked_at
    }
```

## API

Full reference, with conventions, status codes and every endpoint, is in
[`docs/api-endpoints.md`](docs/api-endpoints.md). Summary:

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/{register,login,refresh,logout}` · `GET /api/auth/me` |
| Products | `GET /api/products` · `GET /api/products/availability` · `GET/POST/PATCH/DELETE /api/products/:id` |
| Events | `GET/POST /api/events` · `GET/PATCH/DELETE /api/events/:id` · `PATCH /api/events/:id/{schedule,assignee}` |
| Event actions | `POST /api/events/:id/{submit,cancel,start-review,approve,reject,prepare,deploy,await-return,mark-overdue,return}` |
| Users | `GET /api/users/staff` |

## Scripts

Run these in `backend/` or `frontend/`:

| Command | What it does |
|---|---|
| `npm run dev` | start in watch mode |
| `npm test` | Vitest unit tests |
| `npm run typecheck` | TypeScript check |
| `npm run lint` / `npm run format` | ESLint / Prettier |
| `npm run db:migrate` · `db:generate` · `db:seed` · `db:studio` | backend only: Prisma |

## Roadmap

- [ ] Scheduled job: DEPLOYED → AWAITING_RETURN after `endAt`, AWAITING_RETURN → OVERDUE after
  `returnDueAt` (staff can do both by hand today, and reservations already count unreturned
  equipment, so stock stays correct without it)
- [ ] Cleanup job for expired refresh tokens
- [ ] Swagger / OpenAPI docs
- [ ] Deploy: frontend on Vercel, API on Render, database on Neon
- [ ] LINE Messaging API notifications, equipment usage dashboard
