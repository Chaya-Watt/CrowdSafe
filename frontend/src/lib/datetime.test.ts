import { describe, expect, it } from 'vitest'
import {
  bangkokDateToIso,
  bangkokLocalToIso,
  bangkokLocalToMs,
  isoToBangkokLocal,
} from './datetime'

describe('bangkokLocalToIso', () => {
  it('reads the input as Bangkok time (UTC+7)', () => {
    expect(bangkokLocalToIso('2026-12-20T18:00')).toBe('2026-12-20T11:00:00.000Z')
  })

  it('crosses midnight back into the previous UTC day', () => {
    expect(bangkokLocalToIso('2026-12-20T03:30')).toBe('2026-12-19T20:30:00.000Z')
  })

  it('accepts seconds', () => {
    expect(bangkokLocalToIso('2026-12-20T18:00:30')).toBe('2026-12-20T11:00:30.000Z')
  })

  it('throws on a date that does not exist', () => {
    expect(() => bangkokLocalToIso('2026-02-31T10:00')).toThrow(RangeError)
  })
})

describe('bangkokLocalToMs', () => {
  it.each(['', '2026-12-20', '2026-12-20 18:00', '2026-13-01T10:00', '2026-02-31T10:00'])(
    'is NaN for %j',
    (value) => {
      expect(bangkokLocalToMs(value)).toBeNaN()
    },
  )
})

describe('isoToBangkokLocal', () => {
  it('shows the Bangkok wall time', () => {
    expect(isoToBangkokLocal('2026-12-19T20:30:00.000Z')).toBe('2026-12-20T03:30')
  })

  it('round-trips with bangkokLocalToIso', () => {
    expect(isoToBangkokLocal(bangkokLocalToIso('2027-01-08T17:00'))).toBe('2027-01-08T17:00')
  })
})

describe('bangkokDateToIso', () => {
  it('is Bangkok midnight of that date', () => {
    expect(bangkokDateToIso('2026-12-20')).toBe('2026-12-19T17:00:00.000Z')
  })

  it('adds whole days (the next midnight closes an inclusive range)', () => {
    expect(bangkokDateToIso('2026-12-31', 1)).toBe('2026-12-31T17:00:00.000Z')
  })

  it('is undefined for a date that is not one', () => {
    expect(bangkokDateToIso('')).toBeUndefined()
    expect(bangkokDateToIso('2026-02-30')).toBeUndefined()
  })
})
