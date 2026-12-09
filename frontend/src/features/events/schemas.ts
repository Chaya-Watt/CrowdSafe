import { z } from 'zod'
import type { AvailabilityParams } from '@/features/products/types'
import { bangkokLocalToIso, bangkokLocalToMs, isoToBangkokLocal } from '@/lib/datetime'
import type { EventDetail, EventInput } from './types'

// Mirrors backend events.schemas.ts. Form values are strings (what <input> gives);
// the parsed output is the API body.

export const MAX_ITEMS = 20
export const MAX_PREP_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000

const wholeNumber = (label: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .min(1, { error: `${label} is required`, abort: true })
    .regex(/^\d+$/, { error: 'Enter a whole number', abort: true })
    .transform(Number)
    .pipe(
      z
        .number()
        .min(min, `At least ${min}`)
        .max(max, `At most ${max.toLocaleString('en-US')}`),
    )

// datetime-local value, read as Bangkok time → ISO instant for the API.
const bangkokDateTime = (label: string) =>
  z
    .string()
    .min(1, { error: `${label} is required`, abort: true })
    .refine((value) => !Number.isNaN(bangkokLocalToMs(value)), {
      error: 'Enter a valid date and time',
      abort: true,
    })
    .transform(bangkokLocalToIso)

const prepDays = wholeNumber('Preparation days', 0, MAX_PREP_DAYS)

// `satisfies`: typecheck fails if the parsed form stops matching the API body.
export const eventFormSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(200, 'At most 200 characters'),
    location: z.string().trim().min(1, 'Location is required').max(500, 'At most 500 characters'),
    startAt: bangkokDateTime('Start'),
    endAt: bangkokDateTime('End'),
    prepDays,
    attendees: wholeNumber('Attendees', 1, 1_000_000),
    budget: z
      .string()
      .trim()
      .min(1, { error: 'Budget is required', abort: true })
      .regex(/^\d{1,10}(\.\d{1,2})?$/, 'Must be an amount like 50000 or 50000.50'),
    items: z
      .array(
        z.object({
          productId: z.string().min(1, 'Choose a product'),
          quantity: wholeNumber('Quantity', 1, 1000),
        }),
      )
      .min(1, 'Add at least one item')
      .max(MAX_ITEMS, `At most ${MAX_ITEMS} items`)
      // Flag the repeated row itself, so the error shows next to it.
      .superRefine((items, ctx) => {
        const seen = new Set<string>()
        items.forEach(({ productId }, index) => {
          if (seen.has(productId)) {
            ctx.addIssue({
              code: 'custom',
              message: 'Already in the list',
              path: [index, 'productId'],
            })
          }
          seen.add(productId)
        })
      }),
  })
  .refine((body) => body.endAt > body.startAt, {
    message: 'Must be after the start',
    path: ['endAt'],
  })
  // Same check as the backend, against the clock at submit time.
  .refine((body) => Date.parse(body.startAt) - body.prepDays * DAY_MS >= Date.now(), {
    message: 'Preparation would start in the past: pick a later start or fewer preparation days',
    path: ['startAt'],
  }) satisfies z.ZodType<EventInput>

export type EventFormValues = z.input<typeof eventFormSchema>

export const emptyItem: EventFormValues['items'][number] = { productId: '', quantity: '1' }

export const emptyEventForm: EventFormValues = {
  name: '',
  location: '',
  startAt: '',
  endAt: '',
  prepDays: '1',
  attendees: '',
  budget: '',
  items: [emptyItem],
}

export function toEventFormValues(event: EventDetail): EventFormValues {
  return {
    name: event.name,
    location: event.location,
    startAt: isoToBangkokLocal(event.startAt),
    endAt: isoToBangkokLocal(event.endAt),
    prepDays: String(event.prepDays),
    attendees: String(event.attendees),
    budget: event.budget,
    items: event.items.map((item) => ({
      productId: item.productId,
      quantity: String(item.quantity),
    })),
  }
}

/**
 * The availability query for what's typed so far, or null while the dates aren't usable yet
 * (so the form doesn't fetch on every half-typed value).
 */
export function availabilityParamsOf(
  values: Pick<EventFormValues, 'startAt' | 'endAt' | 'prepDays'>,
): AvailabilityParams | null {
  const start = bangkokLocalToMs(values.startAt)
  const end = bangkokLocalToMs(values.endAt)
  const days = prepDays.safeParse(values.prepDays)
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start || !days.success) return null
  return {
    startAt: new Date(start).toISOString(),
    endAt: new Date(end).toISOString(),
    prepDays: days.data,
  }
}

// Staff "Change schedule" dialog: the reservation window only (backend scheduleSchema).
export const scheduleFormSchema = z.object({
  prepDays,
  returnDueAt: bangkokDateTime('Return due'),
})

export type ScheduleFormValues = z.input<typeof scheduleFormSchema>

export function toScheduleFormValues(event: EventDetail): ScheduleFormValues {
  return { prepDays: String(event.prepDays), returnDueAt: isoToBangkokLocal(event.returnDueAt) }
}
