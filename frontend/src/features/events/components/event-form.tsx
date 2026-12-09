'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useLayoutEffect, useState } from 'react'
import { Controller, useForm, useWatch, type Control } from 'react-hook-form'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { toast } from '@/components/ui/toast'
import { useAvailability, useProducts } from '@/features/products/queries'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage, setServerErrors } from '@/lib/form-errors'
import { useCreateEvent, useSubmitEvent, useUpdateEvent } from '../queries'
import {
  availabilityParamsOf,
  emptyEventForm,
  eventFormSchema,
  MAX_PREP_DAYS,
  toEventFormValues,
  type EventFormValues,
} from '../schemas'
import { EventStatus, type EventDetail, type EventInput } from '../types'
import { EventItemsField, type ProductOption } from './event-items-field'
import { toastSubmitted } from './submit-toast'

// Enough for the whole catalogue today; a searchable picker is the upgrade past that.
const PRODUCT_PAGE_SIZE = 100

type Intent = 'save' | 'submit'

/**
 * Creates an event (DRAFT), or edits `event`. Two data sources: the catalogue (GET /products:
 * names and prices, loaded once) and availability (free units for the typed dates, refetched
 * when they change), joined by productId in the item rows.
 */
export function EventForm({ event }: { event?: EventDetail }) {
  const router = useRouter()
  const products = useProducts({ page: 1, pageSize: PRODUCT_PAGE_SIZE })
  const createEvent = useCreateEvent()
  const updateEvent = useUpdateEvent()
  const submitEvent = useSubmitEvent()
  const form = useForm({
    resolver: zodResolver(eventFormSchema),
    defaultValues: event ? toEventFormValues(event) : emptyEventForm,
  })
  const { errors, isDirty, isSubmitting, isSubmitSuccessful } = form.formState
  const [intent, setIntent] = useState<Intent>('save')

  const [startAt, endAt, prepDays] = useWatch({
    control: form.control,
    name: ['startAt', 'endAt', 'prepDays'],
  })
  const availabilityParams = availabilityParamsOf({ startAt, endAt, prepDays })
  const availability = useAvailability(availabilityParams)
  // Hidden while the dates are unusable, so the placeholder (previous dates) isn't shown.
  const shownAvailability = availabilityParams ? availability.data : undefined

  // Same as ProductForm: Cache Components keeps this page alive after we navigate away, so reset
  // it when hidden after a successful save (an unsaved draft is kept on purpose).
  const [resetWhenHidden, setResetWhenHidden] = useState<EventFormValues | null>(null)
  useLayoutEffect(() => {
    if (!resetWhenHidden) return
    return () => {
      form.reset(resetWhenHidden)
      setResetWhenHidden(null)
    }
  }, [form, resetWhenHidden])

  // Submitting is a status change on a saved event (POST /events/:id/submit), so "Save & submit"
  // is two requests. If the second fails, the event is still saved as a draft: nothing is lost.
  const save = (next: Intent) => async (values: EventInput) => {
    setIntent(next)
    let saved
    try {
      saved = event
        ? await updateEvent.mutateAsync({ id: event.id, input: values })
        : await createEvent.mutateAsync(values)
    } catch (error) {
      setServerErrors(form, error, { fieldForCode: { PRODUCT_UNAVAILABLE: 'items' } })
      return
    }
    setResetWhenHidden(event ? toEventFormValues(saved) : emptyEventForm)

    if (next === 'submit') {
      try {
        const { warnings } = await submitEvent.mutateAsync(saved.id)
        toastSubmitted(saved.name, warnings)
      } catch (error) {
        toast.add({
          type: 'error',
          title: 'Saved, but not submitted',
          description: getErrorMessage(error),
        })
      }
    } else {
      toast.add({
        type: 'success',
        title: event ? 'Changes saved' : 'Draft saved',
        description: saved.name,
      })
    }
    router.push(`/my-events/${saved.id}`)
  }

  // The customer's catalogue lists active products only. An old draft can still hold a product
  // deleted since: add it back from the event, or its <select> would show a blank choice.
  const catalogue: ProductOption[] = (products.data?.data ?? []).map((product) => ({
    id: product.id,
    name: product.name,
    unitPrice: product.unitPrice,
    active: true,
  }))
  const options = [
    ...catalogue,
    ...(event?.items ?? [])
      .filter((item) => !catalogue.some((option) => option.id === item.productId))
      .map((item) => ({
        id: item.productId,
        name: item.productName,
        unitPrice: item.unitPrice,
        active: item.productActive,
      })),
  ]

  // The edit page only opens for DRAFT, SUBMITTED and REJECTED; only SUBMITTED can't submit again.
  const canSubmit = event?.status !== EventStatus.SUBMITTED
  const busy = isSubmitting || isSubmitSuccessful
  const unchanged = event !== undefined && !isDirty

  return (
    <form onSubmit={form.handleSubmit(save('save'))} noValidate className="max-w-3xl">
      <FieldGroup>
        <FieldSet>
          <FieldLegend>Event</FieldLegend>
          <FieldGroup>
            <TextField control={form.control} name="name" label="Name" />
            <TextField control={form.control} name="location" label="Location" />
            <div className="grid gap-6 sm:grid-cols-2">
              <TextField
                control={form.control}
                name="attendees"
                label="Expected attendees"
                inputMode="numeric"
              />
              <TextField
                control={form.control}
                name="budget"
                label="Budget (THB)"
                inputMode="decimal"
                placeholder="50000.00"
              />
            </div>
          </FieldGroup>
        </FieldSet>

        <FieldSet>
          <FieldLegend>Schedule</FieldLegend>
          <FieldDescription>Dates and times are Bangkok time.</FieldDescription>
          <FieldGroup>
            <div className="grid gap-6 sm:grid-cols-2">
              <TextField
                control={form.control}
                name="startAt"
                label="Starts"
                type="datetime-local"
              />
              <TextField control={form.control} name="endAt" label="Ends" type="datetime-local" />
            </div>
            <TextField
              control={form.control}
              name="prepDays"
              label="Preparation days"
              inputMode="numeric"
              description={`Days before the start that we set up the equipment (0–${MAX_PREP_DAYS}).`}
            />
            {shownAvailability && (
              <p className="text-sm text-muted-foreground">
                Equipment is reserved from {formatDateTime(shownAvailability.meta.from)} until it is
                returned, due {formatDateTime(shownAvailability.meta.to)}.
              </p>
            )}
          </FieldGroup>
        </FieldSet>

        <FieldSet>
          <FieldLegend>Equipment</FieldLegend>
          <FieldDescription>
            {availabilityParams
              ? 'Free units are a guide only: stock is confirmed when staff approve your request.'
              : 'Enter the schedule to see how many units are free.'}
          </FieldDescription>
          {products.error ? (
            <p role="alert" className="text-sm text-destructive">
              Couldn&apos;t load products: {getErrorMessage(products.error)}
            </p>
          ) : (
            <EventItemsField
              control={form.control}
              options={options}
              available={
                shownAvailability &&
                new Map(shownAvailability.data.map((a) => [a.productId, a.available]))
              }
            />
          )}
        </FieldSet>

        {errors.root?.server && <FieldError>{errors.root.server.message}</FieldError>}

        <div className="flex flex-wrap gap-3">
          {/* isSubmitSuccessful keeps the buttons disabled while navigating away (no double save). */}
          <Button
            type="submit"
            variant={canSubmit ? 'outline' : 'default'}
            disabled={busy || unchanged}
          >
            {isSubmitting && intent === 'save'
              ? 'Saving…'
              : event && event.status !== EventStatus.DRAFT
                ? 'Save changes'
                : 'Save draft'}
          </Button>
          {canSubmit && (
            <Button
              type="button"
              disabled={busy || unchanged}
              onClick={form.handleSubmit(save('submit'))}
            >
              {isSubmitting && intent === 'submit'
                ? 'Submitting…'
                : event?.status === EventStatus.REJECTED
                  ? 'Save & resubmit'
                  : 'Save & submit'}
            </Button>
          )}
          <Link
            href={event ? `/my-events/${event.id}` : '/my-events'}
            className={buttonVariants({ variant: 'ghost' })}
          >
            Cancel
          </Link>
        </div>
      </FieldGroup>
    </form>
  )
}

type TextFieldName = Exclude<keyof EventFormValues, 'items'>

function TextField({
  control,
  name,
  label,
  type = 'text',
  inputMode,
  placeholder,
  description,
}: {
  control: Control<EventFormValues, unknown, EventInput>
  name: TextFieldName
  label: string
  type?: 'text' | 'datetime-local'
  inputMode?: 'numeric' | 'decimal'
  placeholder?: string
  description?: string
}) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid}>
          <FieldLabel htmlFor={`event-${name}`}>{label}</FieldLabel>
          <Input
            {...field}
            id={`event-${name}`}
            type={type}
            inputMode={inputMode}
            placeholder={placeholder}
            autoComplete="off"
            aria-invalid={fieldState.invalid}
          />
          {description && <FieldDescription>{description}</FieldDescription>}
          {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
        </Field>
      )}
    />
  )
}
