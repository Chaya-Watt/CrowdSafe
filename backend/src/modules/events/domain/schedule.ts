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
