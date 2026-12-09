import { describe, expect, it } from 'vitest'
import { adjustSchedule, planSchedule, prepDaysOf, reschedule } from './schedule.js'

const DAY = 24 * 60 * 60 * 1000
const BASE = Date.UTC(2026, 11, 20, 11) // 2026-12-20 18:00 Bangkok
const day = (n: number) => new Date(BASE + n * DAY)

describe('planSchedule', () => {
  it('prepares prepDays before the start and returns 5 days after the end', () => {
    expect(planSchedule({ startAt: day(0), endAt: day(1), prepDays: 2 })).toEqual({
      startAt: day(0),
      endAt: day(1),
      prepareStartAt: day(-2),
      returnDueAt: day(6),
    })
  })

  it('starts the reservation at the event start when prepDays is 0', () => {
    expect(planSchedule({ startAt: day(0), endAt: day(1), prepDays: 0 }).prepareStartAt).toEqual(
      day(0),
    )
  })
})

describe('reschedule', () => {
  const current = planSchedule({ startAt: day(0), endAt: day(1), prepDays: 2 })

  it('moves prepareStartAt with the new start', () => {
    const next = reschedule(current, { startAt: day(3), endAt: day(4), prepDays: 2 })
    expect(next.prepareStartAt).toEqual(day(1))
  })

  it('moves returnDueAt by as much as endAt moved', () => {
    expect(
      reschedule(current, { startAt: day(0), endAt: day(3), prepDays: 2 }).returnDueAt,
    ).toEqual(day(8))
    expect(
      reschedule(current, { startAt: day(-2), endAt: day(0), prepDays: 2 }).returnDueAt,
    ).toEqual(day(5))
  })

  it('keeps extra return days granted by staff', () => {
    const extended = { ...current, returnDueAt: day(10) } // 9 days after the end, not 5
    expect(
      reschedule(extended, { startAt: day(1), endAt: day(2), prepDays: 2 }).returnDueAt,
    ).toEqual(day(11))
  })
})

describe('adjustSchedule', () => {
  const current = planSchedule({ startAt: day(0), endAt: day(1), prepDays: 2 })

  it('counts the new preparation days back from the event start', () => {
    expect(adjustSchedule(current, { prepDays: 5 })).toEqual({
      ...current,
      prepareStartAt: day(-5),
    })
  })

  it('sets the return due date as given', () => {
    expect(adjustSchedule(current, { returnDueAt: day(10) })).toEqual({
      ...current,
      returnDueAt: day(10),
    })
  })

  it('keeps what is not given, and never moves the event dates', () => {
    expect(adjustSchedule(current, {})).toEqual(current)
    const both = adjustSchedule(current, { prepDays: 0, returnDueAt: day(3) })
    expect(both).toEqual({
      startAt: day(0),
      endAt: day(1),
      prepareStartAt: day(0),
      returnDueAt: day(3),
    })
  })
})

describe('prepDaysOf', () => {
  it('reads back the prepDays used to plan', () => {
    for (const prepDays of [0, 1, 7, 30]) {
      expect(prepDaysOf(planSchedule({ startAt: day(0), endAt: day(1), prepDays }))).toBe(prepDays)
    }
  })
})
