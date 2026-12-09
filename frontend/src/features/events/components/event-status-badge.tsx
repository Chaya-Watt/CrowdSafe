import { Badge } from '@/components/ui/badge'
import { EventStatus, type EventStatusValue } from '../types'

type BadgeVariant = 'default' | 'secondary' | 'destructive' | 'outline'

// Record over every status: adding one to EventStatus fails typecheck until it's labelled here.
const STATUS_DISPLAY: Record<EventStatusValue, { label: string; variant: BadgeVariant }> = {
  [EventStatus.DRAFT]: { label: 'Draft', variant: 'outline' },
  [EventStatus.SUBMITTED]: { label: 'Submitted', variant: 'secondary' },
  [EventStatus.UNDER_REVIEW]: { label: 'Under review', variant: 'secondary' },
  [EventStatus.APPROVED]: { label: 'Approved', variant: 'default' },
  [EventStatus.REJECTED]: { label: 'Rejected', variant: 'destructive' },
  [EventStatus.PREPARING]: { label: 'Preparing', variant: 'default' },
  [EventStatus.DEPLOYED]: { label: 'Deployed', variant: 'default' },
  [EventStatus.AWAITING_RETURN]: { label: 'Awaiting return', variant: 'default' },
  [EventStatus.OVERDUE]: { label: 'Overdue', variant: 'destructive' },
  [EventStatus.RETURNED]: { label: 'Returned', variant: 'outline' },
  [EventStatus.CANCELLED]: { label: 'Cancelled', variant: 'outline' },
}

export const statusLabel = (status: EventStatusValue) => STATUS_DISPLAY[status].label

export function EventStatusBadge({ status }: { status: EventStatusValue }) {
  const { label, variant } = STATUS_DISPLAY[status]
  return <Badge variant={variant}>{label}</Badge>
}
