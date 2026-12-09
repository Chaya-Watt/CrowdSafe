import { describe, expect, it } from 'vitest'
import { EventStatus } from '../../../generated/prisma/enums.js'
import { peakReserved, type HeldItem } from './reservations.js'

// Day numbers stand in for dates so each case reads like a timeline.
const BASE = Date.UTC(2026, 11, 1, 2) // 2026-12-01 09:00 Bangkok
const day = (n: number) => new Date(BASE + n * 24 * 60 * 60 * 1000)

/** Held from day `from` (prepareStartAt) to day `to` (returnDueAt). */
const item = (
  from: number,
  to: number,
  quantity: number,
  status: EventStatus = EventStatus.APPROVED,
): HeldItem => ({ status, prepareStartAt: day(from), returnDueAt: day(to), quantity })

const period = (from: number, to: number | null = null) => ({
  from: day(from),
  to: to === null ? null : day(to),
})

// Before every return date, so nothing is overdue unless a test says so.
const NOW = day(0)
const ALL = period(0)

describe('peakReserved', () => {
  it('is 0 with no items', () => {
    expect(peakReserved([], ALL, NOW)).toBe(0)
  })

  it('is the quantity of a single item', () => {
    expect(peakReserved([item(1, 10, 3)], ALL, NOW)).toBe(3)
  })

  describe('overlapping and separate items', () => {
    it.each([
      ['partly overlapping: add up', [item(1, 10, 3), item(5, 15, 4)], 7],
      ['one inside the other: add up', [item(1, 20, 3), item(5, 10, 4)], 7],
      ['same dates: add up', [item(1, 10, 3), item(1, 10, 4)], 7],
      ['apart: the larger one', [item(1, 10, 3), item(20, 30, 4)], 4],
      ['handed over at the same instant: the larger one', [item(1, 10, 5), item(10, 20, 5)], 5],
    ])('%s', (_, items, expected) => {
      expect(peakReserved(items, ALL, NOW)).toBe(expected)
      expect(peakReserved([...items].reverse(), ALL, NOW)).toBe(expected) // order doesn't matter
    })

    it('finds the busiest moment, not the total', () => {
      // A and C never meet: the peak is B + C = 7, not 2 + 3 + 4 = 9.
      const items = [item(1, 10, 2), item(5, 15, 3), item(12, 20, 4)]
      expect(peakReserved(items, ALL, NOW)).toBe(7)
    })
  })

  describe('statuses', () => {
    it.each([
      EventStatus.APPROVED,
      EventStatus.PREPARING,
      EventStatus.DEPLOYED,
      EventStatus.AWAITING_RETURN,
      EventStatus.OVERDUE,
    ])('counts %s', (status) => {
      expect(peakReserved([item(1, 10, 3, status)], ALL, NOW)).toBe(3)
    })

    it.each([
      EventStatus.DRAFT,
      EventStatus.SUBMITTED,
      EventStatus.UNDER_REVIEW,
      EventStatus.REJECTED,
      EventStatus.RETURNED,
      EventStatus.CANCELLED,
    ])('ignores %s', (status) => {
      expect(peakReserved([item(1, 10, 3, status)], ALL, NOW)).toBe(0)
    })
  })

  describe('inside a window', () => {
    it('ignores items returned at or before the window starts', () => {
      expect(peakReserved([item(1, 10, 9), item(20, 30, 3)], period(10), NOW)).toBe(3)
    })

    it('ignores items that start at or after the window ends', () => {
      expect(peakReserved([item(1, 10, 2), item(10, 20, 9)], period(0, 10), NOW)).toBe(2)
    })

    it('counts an item taken before the window and still out', () => {
      expect(peakReserved([item(1, 20, 4)], period(10), NOW)).toBe(4)
    })

    it('only looks at overlaps inside the window', () => {
      // 2 + 3 overlap on days 5–10, but the window starts on day 10, when only 3 are out.
      expect(peakReserved([item(1, 10, 2), item(5, 15, 3)], period(10, 20), NOW)).toBe(3)
    })
  })

  describe('items not returned by their return date', () => {
    it('keeps them held after the return date', () => {
      const now = day(12)
      const items = [item(1, 10, 5, EventStatus.OVERDUE), item(15, 20, 3)]
      // Without the rule the overdue 5 would look free from day 10.
      expect(peakReserved(items, period(12), now)).toBe(8)
    })

    it('keeps them held when the return date is exactly now', () => {
      const now = day(10)
      expect(peakReserved([item(1, 10, 5, EventStatus.AWAITING_RETURN)], period(10), now)).toBe(5)
    })

    it('still lets a return date that is ahead end the hold', () => {
      const now = day(5)
      expect(peakReserved([item(1, 10, 5), item(10, 20, 5)], period(5), now)).toBe(5)
    })
  })

  it('matches the seed: AI CCTV Camera Kit can go down to 4, not 3', () => {
    const now = new Date('2026-12-09T05:00:00Z')
    const items: HeldItem[] = [
      {
        // Pattaya Music Festival
        status: EventStatus.DEPLOYED,
        prepareStartAt: new Date('2026-12-06T02:00:00Z'),
        returnDueAt: new Date('2026-12-15T16:00:00Z'),
        quantity: 3,
      },
      {
        // Bangkok Countdown Festival
        status: EventStatus.APPROVED,
        prepareStartAt: new Date('2026-12-17T02:00:00Z'),
        returnDueAt: new Date('2026-12-26T11:00:00Z'),
        quantity: 4,
      },
    ]

    expect(peakReserved(items, { from: now, to: null }, now)).toBe(4)
  })
})
