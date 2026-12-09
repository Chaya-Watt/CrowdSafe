// Pure event state machine (no Prisma/Express, unit-tested). The same rules decide both the
// buttons a user sees (allowedActions) and whether a request may run (checkAction).
import { EventStatus, UserRole } from '../../../generated/prisma/enums.js'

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
export type EventAction = (typeof EventAction)[keyof typeof EventAction]

/** Who is acting: a signed-in user, or the cron job (stored as changedById = null). */
export type Actor = { type: 'USER'; userId: string; role: UserRole } | { type: 'SYSTEM' }
export const SYSTEM_ACTOR: Actor = { type: 'SYSTEM' }

/** The event fields the rules read; a Prisma Event row fits as-is. */
export type EventSnapshot = {
  status: EventStatus
  customerId: string
  assignedStaffId: string | null
  prepareStartAt: Date
  returnDueAt: Date
}

/**
 * - OWNER: the customer who created the event
 * - CLAIMER: any staff while nobody is assigned (or the assignee themself)
 * - ASSIGNEE: the staff member responsible for the event
 */
type Who = 'OWNER' | 'CLAIMER' | 'ASSIGNEE' | 'ADMIN' | 'SYSTEM'

type Rule = {
  from: readonly EventStatus[]
  /** The new status; absent = the action changes the event but not its status. */
  to?: EventStatus
  who: readonly Who[]
  /** Not allowed before this moment. */
  notBefore?: (event: EventSnapshot) => Date
  /** Not allowed after this moment. */
  notAfter?: (event: EventSnapshot) => Date
}

const S = EventStatus
const EDITABLE = [S.DRAFT, S.SUBMITTED, S.REJECTED]
const CANCELLABLE = [S.DRAFT, S.SUBMITTED, S.UNDER_REVIEW, S.REJECTED, S.APPROVED]
const SCHEDULABLE = [S.SUBMITTED, S.UNDER_REVIEW, S.APPROVED, S.PREPARING, S.DEPLOYED]
const ASSIGNABLE = [...SCHEDULABLE, S.AWAITING_RETURN, S.OVERDUE]
const STAFF_ONLY: readonly Who[] = ['ASSIGNEE', 'ADMIN']

// Record over every action: adding one to EventAction fails typecheck until it has a rule.
const RULES: Record<EventAction, Rule> = {
  EDIT: { from: EDITABLE, who: ['OWNER'] },
  DELETE: { from: [S.DRAFT], who: ['OWNER'] },
  // Too late once preparation should have started: the customer must move the dates first.
  SUBMIT: {
    from: [S.DRAFT, S.REJECTED],
    to: S.SUBMITTED,
    who: ['OWNER'],
    notAfter: (event) => event.prepareStartAt,
  },
  CANCEL: { from: CANCELLABLE, to: S.CANCELLED, who: ['OWNER'] },
  START_REVIEW: { from: [S.SUBMITTED], to: S.UNDER_REVIEW, who: ['CLAIMER', 'ADMIN'] },
  APPROVE: { from: [S.UNDER_REVIEW], to: S.APPROVED, who: STAFF_ONLY },
  REJECT: { from: [S.UNDER_REVIEW], to: S.REJECTED, who: STAFF_ONLY },
  // Equipment can't go out before its reservation starts: another event may still hold it.
  PREPARE: {
    from: [S.APPROVED],
    to: S.PREPARING,
    who: STAFF_ONLY,
    notBefore: (event) => event.prepareStartAt,
  },
  DEPLOY: { from: [S.PREPARING], to: S.DEPLOYED, who: STAFF_ONLY },
  AWAIT_RETURN: {
    from: [S.DEPLOYED],
    to: S.AWAITING_RETURN,
    who: [...STAFF_ONLY, 'SYSTEM'],
  },
  MARK_OVERDUE: {
    from: [S.AWAITING_RETURN],
    to: S.OVERDUE,
    who: [...STAFF_ONLY, 'SYSTEM'],
    notBefore: (event) => event.returnDueAt,
  },
  RETURN: { from: [S.AWAITING_RETURN, S.OVERDUE], to: S.RETURNED, who: STAFF_ONLY },
  EDIT_SCHEDULE: { from: SCHEDULABLE, who: STAFF_ONLY },
  ASSIGN: { from: ASSIGNABLE, who: ['ADMIN'] },
}

const ALL_ACTIONS = Object.keys(RULES) as EventAction[]

/** Why an action is refused: FORBIDDEN → 403; the others → 409. */
export type Denial = 'FORBIDDEN' | 'WRONG_STATUS' | 'TOO_EARLY' | 'TOO_LATE'

export type ActionCheck = { ok: true; to: EventStatus | null } | { ok: false; reason: Denial }

/**
 * Whether `actor` may take `action` on `event` now, and the status it leads to (null = unchanged).
 * Who is checked before status, so a user without the right gets 403 whatever the status.
 */
export function checkAction(
  action: EventAction,
  event: EventSnapshot,
  actor: Actor,
  now: Date,
): ActionCheck {
  const rule = RULES[action]
  if (!rule.who.some((who) => isActor(who, actor, event))) return { ok: false, reason: 'FORBIDDEN' }
  if (!rule.from.includes(event.status)) return { ok: false, reason: 'WRONG_STATUS' }
  if (rule.notBefore && now < rule.notBefore(event)) return { ok: false, reason: 'TOO_EARLY' }
  if (rule.notAfter && now > rule.notAfter(event)) return { ok: false, reason: 'TOO_LATE' }
  return { ok: true, to: rule.to ?? null }
}

/** Every action `actor` may take on `event` now: the frontend shows buttons for exactly these. */
export function allowedActions(event: EventSnapshot, actor: Actor, now: Date): EventAction[] {
  return ALL_ACTIONS.filter((action) => checkAction(action, event, actor, now).ok)
}

function isActor(who: Who, actor: Actor, event: EventSnapshot): boolean {
  if (actor.type === 'SYSTEM') return who === 'SYSTEM'
  const { role, userId } = actor
  switch (who) {
    case 'OWNER':
      return role === UserRole.CUSTOMER && userId === event.customerId
    case 'CLAIMER':
      return (
        role === UserRole.STAFF &&
        (event.assignedStaffId === null || event.assignedStaffId === userId)
      )
    case 'ASSIGNEE':
      return role === UserRole.STAFF && event.assignedStaffId === userId
    case 'ADMIN':
      return role === UserRole.ADMIN
    case 'SYSTEM':
      return false
  }
}
