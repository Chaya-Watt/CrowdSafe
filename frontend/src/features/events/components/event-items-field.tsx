'use client'

import { Trash2Icon } from 'lucide-react'
import { Controller, useFieldArray, useFormState, useWatch, type Control } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { formatMoney } from '@/lib/format'
import { emptyItem, MAX_ITEMS, type EventFormValues } from '../schemas'
import type { EventInput } from '../types'

export type ProductOption = {
  id: string
  name: string
  unitPrice: string
  /** false = deleted product still on an old draft: shown so the customer can remove it. */
  active: boolean
}

type Props = {
  control: Control<EventFormValues, unknown, EventInput>
  options: ProductOption[]
  /** Free units per product for the dates typed so far; undefined until they're usable. */
  available: Map<string, number> | undefined
}

/** The equipment rows of <EventForm>, with a live cost estimate. */
export function EventItemsField({ control, options, available }: Props) {
  const { fields, append, remove } = useFieldArray({ control, name: 'items' })
  const items = useWatch({ control, name: 'items' })
  const budget = useWatch({ control, name: 'budget' })
  const { errors } = useFormState({ control, name: 'items' })
  const byId = new Map(options.map((option) => [option.id, option]))

  // Preview only: the backend computes the real total (and prices) on save.
  const estimate = items.reduce((sum, item) => {
    const price = byId.get(item.productId)?.unitPrice
    const quantity = Number(item.quantity)
    return price && Number.isInteger(quantity) && quantity > 0
      ? sum + quantity * Number(price)
      : sum
  }, 0)
  const overBudget = budget.trim() !== '' && estimate > Number(budget)
  const listError = errors.items?.message ?? errors.items?.root?.message

  return (
    <div className="flex flex-col gap-3">
      {fields.map((row, index) => {
        const chosen = items[index]?.productId ?? ''
        const option = byId.get(chosen)
        const free = chosen ? available?.get(chosen) : undefined
        const quantity = Number(items[index]?.quantity)
        // Products already on another row aren't offered again.
        const taken = new Set(items.filter((_, i) => i !== index).map((item) => item.productId))

        return (
          <div
            key={row.id}
            className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[1fr_7rem_auto] sm:items-start"
          >
            <Controller
              name={`items.${index}.productId`}
              control={control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor={`item-${index}-product`}>Product</FieldLabel>
                  <NativeSelect
                    {...field}
                    id={`item-${index}-product`}
                    className="w-full"
                    aria-invalid={fieldState.invalid}
                  >
                    <NativeSelectOption value="" disabled>
                      Choose a product
                    </NativeSelectOption>
                    {options
                      .filter((o) => o.id === field.value || (o.active && !taken.has(o.id)))
                      .map((o) => (
                        <NativeSelectOption key={o.id} value={o.id}>
                          {o.active
                            ? `${o.name} · ${formatMoney(o.unitPrice)}`
                            : `${o.name} (no longer available)`}
                        </NativeSelectOption>
                      ))}
                  </NativeSelect>
                  {option && !option.active ? (
                    <FieldDescription className="text-destructive">
                      This product was removed from the catalogue. Remove this item to submit.
                    </FieldDescription>
                  ) : free !== undefined ? (
                    <FieldDescription className={quantity > free ? 'text-destructive' : undefined}>
                      {quantity > free
                        ? `Only ${free} free on these dates. Staff will confirm when they review.`
                        : `${free} free on these dates`}
                    </FieldDescription>
                  ) : null}
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />
            <Controller
              name={`items.${index}.quantity`}
              control={control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor={`item-${index}-quantity`}>Quantity</FieldLabel>
                  <Input
                    {...field}
                    id={`item-${index}-quantity`}
                    inputMode="numeric"
                    autoComplete="off"
                    aria-invalid={fieldState.invalid}
                  />
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="sm:mt-6"
              aria-label={`Remove item ${index + 1}`}
              disabled={fields.length === 1}
              onClick={() => remove(index)}
            >
              <Trash2Icon />
            </Button>
          </div>
        )
      })}

      {listError && <FieldError>{listError}</FieldError>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          type="button"
          variant="outline"
          disabled={fields.length >= MAX_ITEMS}
          onClick={() => append(emptyItem)}
        >
          Add item
        </Button>
        <p className="text-sm">
          Estimated total{' '}
          <span className="font-semibold tabular-nums">{formatMoney(estimate.toFixed(2))}</span>
          {overBudget && <span className="text-destructive"> · over your budget</span>}
        </p>
      </div>
    </div>
  )
}
