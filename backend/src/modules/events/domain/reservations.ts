// Pure reservation math (no Prisma/Express, unit-tested): how many units are held at once.
import { EventStatus } from '../../../generated/prisma/enums.js'

/** Statuses whose items count as held stock. */
export const RESERVING_STATUSES = [
  EventStatus.APPROVED,
  EventStatus.PREPARING,
  EventStatus.DEPLOYED,
  EventStatus.AWAITING_RETURN,
  EventStatus.OVERDUE,
] as const satisfies readonly EventStatus[]

const RESERVING = new Set<EventStatus>(RESERVING_STATUSES)

/** One event item, shaped like the DB row so callers can pass query results straight in. */
export type HeldItem = {
  status: EventStatus
  prepareStartAt: Date
  returnDueAt: Date
  quantity: number
}

/** The period to check. `to: null` = no end (e.g. from now on, when lowering stock). */
export type Window = { from: Date; to: Date | null }

/**
 * The most units held at the same moment inside `window`. Applies every rule itself
 * (reserving statuses only, unreturned items stay held), so callers can't skip one.
 */
export function peakReserved(items: readonly HeldItem[], window: Window, now: Date): number {
  const reservations = items
    .filter((item) => RESERVING.has(item.status))
    .map((item) => ({ ...reservationRange(item, now), quantity: item.quantity }))

  return sweepPeak(reservations, {
    start: window.from.getTime(),
    end: window.to?.getTime() ?? Infinity,
  })
}

// ── Internals: epoch ms, so "no end" can be Infinity and times sort by subtraction ──

/** Half-open range [start, end). */
type TimeRange = { start: number; end: number }

type Reservation = TimeRange & { quantity: number }

/** Half-open, so a range ending at t and one starting at t don't overlap (items are handed over). */
function overlaps(a: TimeRange, b: TimeRange): boolean {
  return a.start < b.end && a.end > b.start
}

/**
 * prepareStartAt → returnDueAt. Once returnDueAt has passed the items are still out
 * (returned events aren't reserving), so the range stays open until RETURNED.
 */
function reservationRange(item: HeldItem, now: Date): TimeRange {
  const end = item.returnDueAt.getTime()
  return { start: item.prepareStartAt.getTime(), end: end <= now.getTime() ? Infinity : end }
}

/**
 * Sweep line, O(n log n): each reservation becomes +quantity at its start and −quantity at its
 * end; walking them in time order, the running total's maximum is the peak.
 */
function sweepPeak(reservations: readonly Reservation[], window: TimeRange): number {
  const changes: { at: number; delta: number }[] = []

  for (const r of reservations) {
    if (!overlaps(r, window)) continue
    // Clip to the window: not needed for the result (see docs/notes.md), but makes it obvious.
    changes.push({ at: Math.max(r.start, window.start), delta: r.quantity })
    const end = Math.min(r.end, window.end)
    // Open-ended: never released inside the window, so no release point (and no Infinity to sort).
    if (end !== Infinity) changes.push({ at: end, delta: -r.quantity })
  }

  // Same instant: release before taking, because ranges are half-open.
  changes.sort((a, b) => a.at - b.at || a.delta - b.delta)

  let held = 0
  let peak = 0
  for (const { delta } of changes) {
    held += delta
    peak = Math.max(peak, held)
  }
  return peak
}
