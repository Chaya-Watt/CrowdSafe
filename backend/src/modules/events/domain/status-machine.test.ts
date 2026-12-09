import { describe, expect, it } from 'vitest'
import { EventStatus, UserRole } from '../../../generated/prisma/enums.js'
import {
  allowedActions,
  checkAction,
  EventAction,
  SYSTEM_ACTOR,
  type Actor,
  type EventSnapshot,
} from './status-machine.js'

const S = EventStatus
const A = EventAction

const DAY = 24 * 60 * 60 * 1000
const NOW = new Date(Date.UTC(2026, 11, 10, 2)) // 2026-12-10 09:00 Bangkok
const day = (n: number) => new Date(NOW.getTime() + n * DAY)

const user = (userId: string, role: UserRole): Actor => ({ type: 'USER', userId, role })
const owner = user('customer-1', UserRole.CUSTOMER)
const otherCustomer = user('customer-2', UserRole.CUSTOMER)
const assignee = user('staff-1', UserRole.STAFF)
const otherStaff = user('staff-2', UserRole.STAFF)
const admin = user('admin-1', UserRole.ADMIN)

/** Owned by customer-1, assigned to staff-1, preparation already started, return not yet due. */
const event = (status: EventStatus, changes: Partial<EventSnapshot> = {}): EventSnapshot => ({
  status,
  customerId: 'customer-1',
  assignedStaffId: 'staff-1',
  prepareStartAt: day(-1),
  returnDueAt: day(3),
  ...changes,
})

describe('allowedActions', () => {
  it.each([
    [S.DRAFT, [A.EDIT, A.DELETE, A.SUBMIT, A.CANCEL]],
    [S.SUBMITTED, [A.EDIT, A.CANCEL]],
    [S.UNDER_REVIEW, [A.CANCEL]],
    [S.REJECTED, [A.EDIT, A.SUBMIT, A.CANCEL]],
    [S.APPROVED, [A.CANCEL]],
    [S.PREPARING, []],
    [S.RETURNED, []],
    [S.CANCELLED, []],
  ])('owner on %s', (status, expected) => {
    // Preparation still ahead, so submitting isn't too late.
    expect(allowedActions(event(status, { prepareStartAt: day(2) }), owner, NOW)).toEqual(expected)
  })

  it.each([
    [S.SUBMITTED, [A.START_REVIEW, A.EDIT_SCHEDULE]],
    [S.UNDER_REVIEW, [A.APPROVE, A.REJECT, A.EDIT_SCHEDULE]],
    [S.APPROVED, [A.PREPARE, A.EDIT_SCHEDULE]],
    [S.PREPARING, [A.DEPLOY, A.EDIT_SCHEDULE]],
    [S.DEPLOYED, [A.AWAIT_RETURN, A.EDIT_SCHEDULE]],
    [S.AWAITING_RETURN, [A.RETURN]],
    [S.OVERDUE, [A.RETURN]],
    [S.DRAFT, []],
    [S.REJECTED, []],
    [S.RETURNED, []],
  ])('assignee on %s', (status, expected) => {
    expect(allowedActions(event(status), assignee, NOW)).toEqual(expected)
  })

  it('gives admin every staff action plus reassigning', () => {
    expect(allowedActions(event(S.UNDER_REVIEW), admin, NOW)).toEqual([
      A.APPROVE,
      A.REJECT,
      A.EDIT_SCHEDULE,
      A.ASSIGN,
    ])
  })

  it('gives nothing to a customer who does not own the event', () => {
    for (const status of Object.values(S)) {
      expect(allowedActions(event(status), otherCustomer, NOW)).toEqual([])
    }
  })

  // The ids still match, but the role no longer does (e.g. after an admin changed it).
  it('gives nothing to the owner id once it is no longer a customer', () => {
    const promoted = user('customer-1', UserRole.STAFF)
    expect(allowedActions(event(S.DRAFT), promoted, NOW)).toEqual([])
  })

  it('gives nothing to the assignee id once it is no longer staff', () => {
    const demoted = user('staff-1', UserRole.CUSTOMER)
    expect(allowedActions(event(S.UNDER_REVIEW), demoted, NOW)).toEqual([])
  })

  it('gives nothing to staff on an event assigned to someone else', () => {
    for (const status of Object.values(S)) {
      expect(allowedActions(event(status), otherStaff, NOW)).toEqual([])
    }
  })
})

describe('checkAction', () => {
  it('returns the next status of a transition', () => {
    expect(checkAction(A.APPROVE, event(S.UNDER_REVIEW), assignee, NOW)).toEqual({
      ok: true,
      to: S.APPROVED,
    })
  })

  it('returns to: null for actions that keep the status', () => {
    expect(checkAction(A.EDIT, event(S.DRAFT), owner, NOW)).toEqual({ ok: true, to: null })
  })

  it('lets any staff claim an unassigned event', () => {
    const unassigned = event(S.SUBMITTED, { assignedStaffId: null })
    expect(checkAction(A.START_REVIEW, unassigned, otherStaff, NOW).ok).toBe(true)
  })

  it("refuses to claim another staff member's event", () => {
    expect(checkAction(A.START_REVIEW, event(S.SUBMITTED), otherStaff, NOW)).toEqual({
      ok: false,
      reason: 'FORBIDDEN',
    })
  })

  it('checks who before status: no right means 403 whatever the status', () => {
    expect(checkAction(A.APPROVE, event(S.DRAFT), owner, NOW)).toEqual({
      ok: false,
      reason: 'FORBIDDEN',
    })
  })

  it('refuses an allowed actor in the wrong status', () => {
    expect(checkAction(A.APPROVE, event(S.SUBMITTED), assignee, NOW)).toEqual({
      ok: false,
      reason: 'WRONG_STATUS',
    })
  })

  it('refuses to prepare before the reservation starts', () => {
    const later = event(S.APPROVED, { prepareStartAt: day(2) })
    expect(checkAction(A.PREPARE, later, assignee, NOW)).toEqual({
      ok: false,
      reason: 'TOO_EARLY',
    })
    expect(checkAction(A.PREPARE, later, assignee, day(2)).ok).toBe(true)
  })

  it('refuses to submit once preparation should have started', () => {
    const draft = event(S.DRAFT, { prepareStartAt: day(2) })
    expect(checkAction(A.SUBMIT, draft, owner, day(2)).ok).toBe(true)
    expect(checkAction(A.SUBMIT, draft, owner, new Date(day(2).getTime() + 1))).toEqual({
      ok: false,
      reason: 'TOO_LATE',
    })
    // Editing stays open, so the customer can move the dates and then submit.
    expect(allowedActions(event(S.DRAFT), owner, NOW)).toEqual([A.EDIT, A.DELETE, A.CANCEL])
  })

  it('refuses to mark overdue before the return is due', () => {
    const awaiting = event(S.AWAITING_RETURN)
    expect(checkAction(A.MARK_OVERDUE, awaiting, assignee, NOW)).toEqual({
      ok: false,
      reason: 'TOO_EARLY',
    })
    expect(checkAction(A.MARK_OVERDUE, awaiting, assignee, day(3)).ok).toBe(true)
  })

  it('lets the cron job move deployed and late events only', () => {
    expect(checkAction(A.AWAIT_RETURN, event(S.DEPLOYED), SYSTEM_ACTOR, NOW).ok).toBe(true)
    expect(checkAction(A.MARK_OVERDUE, event(S.AWAITING_RETURN), SYSTEM_ACTOR, day(3)).ok).toBe(
      true,
    )
    expect(checkAction(A.APPROVE, event(S.UNDER_REVIEW), SYSTEM_ACTOR, NOW).ok).toBe(false)
    expect(checkAction(A.RETURN, event(S.OVERDUE), SYSTEM_ACTOR, NOW).ok).toBe(false)
  })

  it('follows the happy path from draft to returned', () => {
    // Submitted before preparation starts (day -1), prepared and returned after.
    const path = [
      [A.SUBMIT, owner, S.DRAFT, S.SUBMITTED, day(-2)],
      [A.START_REVIEW, assignee, S.SUBMITTED, S.UNDER_REVIEW, day(-2)],
      [A.APPROVE, assignee, S.UNDER_REVIEW, S.APPROVED, day(-2)],
      [A.PREPARE, assignee, S.APPROVED, S.PREPARING, NOW],
      [A.DEPLOY, assignee, S.PREPARING, S.DEPLOYED, NOW],
      [A.AWAIT_RETURN, assignee, S.DEPLOYED, S.AWAITING_RETURN, NOW],
      [A.RETURN, assignee, S.AWAITING_RETURN, S.RETURNED, NOW],
    ] as const
    for (const [action, actor, from, to, at] of path) {
      expect(checkAction(action, event(from), actor, at)).toEqual({ ok: true, to })
    }
  })
})
