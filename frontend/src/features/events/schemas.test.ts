import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  availabilityParamsOf,
  eventFormSchema,
  toEventFormValues,
  type EventFormValues,
} from './schemas'
import type { EventDetail } from './types'

// 1 Dec 2026, 10:00 Bangkok
const NOW = new Date('2026-12-01T03:00:00.000Z')

const valid: EventFormValues = {
  name: ' Countdown ',
  location: 'Central World',
  startAt: '2026-12-31T18:00',
  endAt: '2027-01-01T02:00',
  prepDays: '2',
  attendees: '5000',
  budget: '150000.50',
  items: [
    { productId: 'a', quantity: '3' },
    { productId: 'b', quantity: '10' },
  ],
}

function issues(values: EventFormValues) {
  const result = eventFormSchema.safeParse(values)
  return result.success
    ? {}
    : Object.fromEntries(result.error.issues.map((i) => [i.path.join('.'), i.message]))
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})
afterEach(() => vi.useRealTimers())

describe('eventFormSchema', () => {
  it('turns form strings into the API body, reading dates as Bangkok time', () => {
    expect(eventFormSchema.parse(valid)).toEqual({
      name: 'Countdown',
      location: 'Central World',
      startAt: '2026-12-31T11:00:00.000Z',
      endAt: '2026-12-31T19:00:00.000Z',
      prepDays: 2,
      attendees: 5000,
      budget: '150000.50',
      items: [
        { productId: 'a', quantity: 3 },
        { productId: 'b', quantity: 10 },
      ],
    })
  })

  it('needs the end after the start', () => {
    expect(issues({ ...valid, endAt: valid.startAt })).toEqual({ endAt: 'Must be after the start' })
  })

  it('rejects preparation that would start in the past', () => {
    // Starts 2 Dec 10:00, 2 days of preparation → 30 Nov.
    expect(issues({ ...valid, startAt: '2026-12-02T10:00', prepDays: '2' })).toHaveProperty(
      'startAt',
    )
    expect(issues({ ...valid, startAt: '2026-12-02T10:00', prepDays: '0' })).toEqual({})
  })

  it('flags the repeated product on its own row', () => {
    const items = [...valid.items, { productId: 'a', quantity: '1' }]
    expect(issues({ ...valid, items })).toEqual({ 'items.2.productId': 'Already in the list' })
  })

  it('limits preparation days, quantity and item count', () => {
    expect(issues({ ...valid, prepDays: '31' })).toHaveProperty('prepDays', 'At most 30')
    expect(issues({ ...valid, prepDays: '1.5' })).toEqual({ prepDays: 'Enter a whole number' })
    expect(issues({ ...valid, items: [{ productId: 'a', quantity: '0' }] })).toEqual({
      'items.0.quantity': 'At least 1',
    })
    expect(issues({ ...valid, items: [] })).toEqual({ items: 'Add at least one item' })
  })

  it('gives one message for an empty required field', () => {
    expect(issues({ ...valid, attendees: '' })).toEqual({ attendees: 'Attendees is required' })
    expect(issues({ ...valid, startAt: '' })).toEqual({ startAt: 'Start is required' })
  })
})

describe('toEventFormValues', () => {
  it('round-trips through the schema', () => {
    const event = { ...eventFormSchema.parse(valid), prepDays: 2 } as unknown as EventDetail
    expect(toEventFormValues({ ...event, items: [] } as EventDetail)).toMatchObject({
      startAt: valid.startAt,
      endAt: valid.endAt,
      prepDays: '2',
      attendees: '5000',
    })
  })
})

describe('availabilityParamsOf', () => {
  it('is null until both dates and the preparation days are usable', () => {
    expect(availabilityParamsOf({ ...valid, endAt: '' })).toBeNull()
    expect(availabilityParamsOf({ ...valid, endAt: valid.startAt })).toBeNull()
    expect(availabilityParamsOf({ ...valid, prepDays: '99' })).toBeNull()
  })

  it('sends ISO instants', () => {
    expect(availabilityParamsOf(valid)).toEqual({
      startAt: '2026-12-31T11:00:00.000Z',
      endAt: '2026-12-31T19:00:00.000Z',
      prepDays: 2,
    })
  })
})
