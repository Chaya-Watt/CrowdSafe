// <input type="datetime-local"> gives "2026-12-20T18:00" with no timezone. The business runs on
// Bangkok time, so the value is always read as +07:00, whatever timezone the user's computer is
// set to. Thailand has no DST, so a fixed offset is exact.

const BANGKOK_OFFSET = '+07:00'
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000

/** "2026-12-20T18:00" or "…T18:00:30" (what datetime-local can give). */
export const LOCAL_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/

/** Bangkok wall time → epoch ms, or NaN if it isn't a real date (e.g. 31 Feb). */
export function bangkokLocalToMs(local: string): number {
  if (!LOCAL_DATETIME.test(local)) return Number.NaN
  const ms = Date.parse(`${local}${BANGKOK_OFFSET}`)
  if (Number.isNaN(ms)) return ms
  // Date.parse rolls 31 Feb over to 3 Mar instead of failing: reject anything that didn't round-trip.
  return isoToBangkokLocal(ms).slice(0, 16) === local.slice(0, 16) ? ms : Number.NaN
}

/** "2026-12-20T18:00" (Bangkok) → "2026-12-20T11:00:00.000Z". @throws RangeError if invalid. */
export function bangkokLocalToIso(local: string): string {
  return new Date(bangkokLocalToMs(local)).toISOString()
}

const DAY_MS = 24 * 60 * 60 * 1000

/** "2026-12-20" (a date input) → the ISO instant of that Bangkok midnight, `addDays` later. */
export function bangkokDateToIso(date: string, addDays = 0): string | undefined {
  const ms = bangkokLocalToMs(`${date}T00:00`)
  return Number.isNaN(ms) ? undefined : new Date(ms + addDays * DAY_MS).toISOString()
}

/** ISO string or epoch ms → "2026-12-20T18:00", the Bangkok wall time for a datetime-local input. */
export function isoToBangkokLocal(instant: string | number): string {
  const ms = typeof instant === 'number' ? instant : Date.parse(instant)
  // Shift the instant by the offset, then read it as if it were UTC.
  return new Date(ms + BANGKOK_OFFSET_MS).toISOString().slice(0, 16)
}
