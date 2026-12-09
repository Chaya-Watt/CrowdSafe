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
