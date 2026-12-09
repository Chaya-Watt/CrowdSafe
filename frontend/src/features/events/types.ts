// DTOs from the backend (backend/src/modules/events/events.dto.ts). Dates are ISO strings,
// money is a decimal string ("45000.00").

// Mirrors the event_status enum in backend/prisma/schema.prisma.
export const EventStatus = {
  DRAFT: 'DRAFT',
  SUBMITTED: 'SUBMITTED',
  UNDER_REVIEW: 'UNDER_REVIEW',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  PREPARING: 'PREPARING',
  DEPLOYED: 'DEPLOYED',
  AWAITING_RETURN: 'AWAITING_RETURN',
  OVERDUE: 'OVERDUE',
  RETURNED: 'RETURNED',
  CANCELLED: 'CANCELLED',
} as const

export type EventStatusValue = (typeof EventStatus)[keyof typeof EventStatus]

// Mirrors EventAction in backend domain/status-machine.ts. The backend sends the ones the
// current user may do now (allowedActions); the UI shows buttons for those and nothing else.
export const EventAction = {
  EDIT: 'EDIT',
  DELETE: 'DELETE',
  SUBMIT: 'SUBMIT',
  CANCEL: 'CANCEL',
  START_REVIEW: 'START_REVIEW',
  APPROVE: 'APPROVE',
  REJECT: 'REJECT',
  PREPARE: 'PREPARE',
  DEPLOY: 'DEPLOY',
  AWAIT_RETURN: 'AWAIT_RETURN',
  MARK_OVERDUE: 'MARK_OVERDUE',
  RETURN: 'RETURN',
  EDIT_SCHEDULE: 'EDIT_SCHEDULE',
  ASSIGN: 'ASSIGN',
} as const

export type EventActionValue = (typeof EventAction)[keyof typeof EventAction]

export type UserRef = { id: string; name: string }

/** A row of GET /api/events. */
export type EventSummary = {
  id: string
  name: string
  location: string
  status: EventStatusValue
  startAt: string
  endAt: string
  attendees: number
  budget: string
  totalCost: string
  itemCount: number
  customer: UserRef
  /** null = nobody has picked the request up yet. */
  assignedStaff: UserRef | null
  createdAt: string
  updatedAt: string
}

export type EventItem = {
  productId: string
  /** Live name/price while DRAFT, the snapshot taken at submit after that. */
  productName: string
  quantity: number
  unitPrice: string
  lineTotal: string
  /** false = the product was deleted: a DRAFT must drop it before submitting. */
  productActive: boolean
}

export type StatusHistory = {
  id: string
  /** null = the event was created. */
  fromStatus: EventStatusValue | null
  toStatus: EventStatusValue
  /** null = the system (scheduled job), or a deleted user. */
  changedBy: UserRef | null
  note: string | null
  createdAt: string
}

/** GET /api/events/:id */
export type EventDetail = Omit<EventSummary, 'itemCount' | 'customer'> & {
  rejectReason: string | null
  /** Equipment is reserved from prepareStartAt to returnDueAt. */
  prepareStartAt: string
  returnDueAt: string
  prepDays: number
  customer: UserRef & { email: string }
  items: EventItem[]
  statusHistories: StatusHistory[]
  allowedActions: EventActionValue[]
}

/** Body of POST /api/events and PATCH /api/events/:id (the full event every time). */
export type EventInput = {
  name: string
  location: string
  startAt: string
  endAt: string
  prepDays: number
  attendees: number
  budget: string
  items: { productId: string; quantity: number }[]
}

/** Staff queue only: whose events. A staff id, or one of these. */
export type AssigneeFilter = 'me' | 'unassigned' | (string & {})

export type EventListParams = {
  page: number
  pageSize: number
  status?: EventStatusValue
  assignee?: AssigneeFilter
  /** ISO instants: events whose dates overlap [from, to). */
  from?: string
  to?: string
  q?: string
}

/** Submit doesn't block on short stock: staff decide at approval. */
export type StockWarning = {
  productId: string
  productName: string
  requested: number
  available: number
}
