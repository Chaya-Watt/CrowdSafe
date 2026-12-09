// Pure schedule math: the reservation window (prepareStartAt → returnDueAt) around an event.
// A day is a fixed 24 h: Thailand has no daylight saving time, so this never drifts an hour.

/** Default days after endAt to bring the equipment back. */
export const RETURN_GRACE_DAYS = 5
export const MAX_PREP_DAYS = 30

const DAY_MS = 24 * 60 * 60 * 1000

export type Schedule = { startAt: Date; endAt: Date; prepareStartAt: Date; returnDueAt: Date }

/** What the customer enters: prepDays is not stored, only prepareStartAt. */
export type ScheduleInput = { startAt: Date; endAt: Date; prepDays: number }

/** The schedule of a new event: prepare `prepDays` before the start, return 5 days after the end. */
export function planSchedule({ startAt, endAt, prepDays }: ScheduleInput): Schedule {
  return {
    startAt,
    endAt,
    prepareStartAt: addDays(startAt, -prepDays),
    returnDueAt: addDays(endAt, RETURN_GRACE_DAYS),
  }
}

/**
 * The schedule after the customer edits dates: like planSchedule, except returnDueAt moves by
 * as much as endAt moved, so extra return days that staff granted aren't lost.
 */
export function reschedule(current: Schedule, next: ScheduleInput): Schedule {
  const endShift = next.endAt.getTime() - current.endAt.getTime()
  return {
    ...planSchedule(next),
    returnDueAt: new Date(current.returnDueAt.getTime() + endShift),
  }
}

/** What staff may change: the preparation days, the return due date, or both. */
export type ScheduleAdjustment = { prepDays?: number; returnDueAt?: Date }

/**
 * The schedule after staff adjust it. The event dates stay; only the reservation window moves.
 * Validation (not in the past, return after the end) is the caller's: it needs the clock.
 */
export function adjustSchedule(
  current: Schedule,
  { prepDays, returnDueAt }: ScheduleAdjustment,
): Schedule {
  return {
    ...current,
    prepareStartAt:
      prepDays === undefined ? current.prepareStartAt : addDays(current.startAt, -prepDays),
    returnDueAt: returnDueAt ?? current.returnDueAt,
  }
}

/** The preparation days shown in forms, derived from the stored dates. */
export function prepDaysOf({
  startAt,
  prepareStartAt,
}: Pick<Schedule, 'startAt' | 'prepareStartAt'>) {
  return Math.round((startAt.getTime() - prepareStartAt.getTime()) / DAY_MS)
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS)
}
