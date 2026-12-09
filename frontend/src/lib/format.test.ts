import { describe, expect, it } from 'vitest'
import { formatDate, formatDateTime, formatMoney } from './format'

describe('formatMoney', () => {
  it.each([
    ['45000.00', '฿45,000.00'],
    ['1999.5', '฿1,999.50'],
    ['0', '฿0.00'],
    ['9999999999.99', '฿9,999,999,999.99'], // largest decimal(12,2)
  ])('%s → %s', (amount, expected) => {
    expect(formatMoney(amount)).toBe(expected)
  })
})

describe('dates are shown in Bangkok time, whatever the machine time zone', () => {
  // 2026-12-06 02:00 UTC = 09:00 in Bangkok; 20:00 UTC on the 6th = 03:00 on the 7th in Bangkok.
  it('formatDateTime', () => {
    expect(formatDateTime('2026-12-06T02:00:00.000Z')).toBe('6 Dec 2026, 09:00')
    expect(formatDateTime('2026-12-06T20:00:00.000Z')).toBe('7 Dec 2026, 03:00')
  })

  it('formatDate uses the Bangkok date, not the UTC date', () => {
    expect(formatDate('2026-12-06T20:00:00.000Z')).toBe('7 Dec 2026')
  })
})
