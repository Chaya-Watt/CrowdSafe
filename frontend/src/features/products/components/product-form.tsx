'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useLayoutEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { Button, buttonVariants } from '@/components/ui/button'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { toast } from '@/components/ui/toast'
import { setServerErrors } from '@/lib/form-errors'
import { useCreateProduct, useUpdateProduct } from '../queries'
import {
  emptyProductForm,
  pickChanged,
  productFormSchema,
  toProductFormValues,
  type ProductFormValues,
} from '../schemas'
import type { ProductDetail, ProductInput } from '../types'

type FieldConfig = {
  name: keyof ProductFormValues
  label: string
  inputMode?: 'text' | 'numeric' | 'decimal' | 'url'
  placeholder?: string
  description?: string
}

/** Creates a product, or edits `product` (sending only the changed fields). */
export function ProductForm({ product }: { product?: ProductDetail }) {
  const router = useRouter()
  const createProduct = useCreateProduct()
  const updateProduct = useUpdateProduct()
  const form = useForm({
    resolver: zodResolver(productFormSchema),
    defaultValues: product ? toProductFormValues(product) : emptyProductForm,
  })
  const { errors, isDirty, isSubmitting, isSubmitSuccessful, dirtyFields } = form.formState

  // Cache Components keeps this page alive (hidden by <Activity>) after we navigate away, so
  // coming back would show a form stuck in its "submitted" state with stale defaults. Reset it
  // when hidden, only after a successful save: an unsaved draft is kept on purpose.
  const [resetWhenHidden, setResetWhenHidden] = useState<ProductFormValues | null>(null)
  useLayoutEffect(() => {
    if (!resetWhenHidden) return
    return () => {
      form.reset(resetWhenHidden)
      setResetWhenHidden(null)
    }
  }, [form, resetWhenHidden])

  async function onSubmit(values: ProductInput) {
    let saved
    try {
      if (product) {
        saved = await updateProduct.mutateAsync({
          id: product.id,
          patch: pickChanged(values, dirtyFields),
        })
        // The saved values become the new baseline for dirtyFields on the next edit.
        setResetWhenHidden(toProductFormValues(saved))
      } else {
        saved = await createProduct.mutateAsync(values)
        setResetWhenHidden(emptyProductForm)
      }
    } catch (error) {
      setServerErrors(form, error, { fieldForCode: { STOCK_BELOW_RESERVED: 'totalStock' } })
      return
    }
    toast.add({
      type: 'success',
      title: product ? 'Product saved' : 'Product created',
      description: saved.name,
    })
    router.push(`/admin/products/${saved.id}`)
  }

  const fields: FieldConfig[] = [
    { name: 'name', label: 'Name', placeholder: 'AI CCTV Camera Kit' },
    {
      name: 'totalStock',
      label: 'Total stock',
      inputMode: 'numeric',
      placeholder: '0',
      description: product?.reservedPeak
        ? `Up to ${product.reservedPeak} units are reserved at the same time, so stock can't go below ${product.reservedPeak}.`
        : undefined,
    },
    { name: 'unitPrice', label: 'Unit price (THB)', inputMode: 'decimal', placeholder: '1500.00' },
    {
      name: 'imageUrl',
      label: 'Image URL',
      inputMode: 'url',
      placeholder: 'https://…',
      description: 'Optional. Leave empty for no image.',
    },
  ]

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="max-w-xl">
      <FieldGroup>
        {fields.map(({ name, label, inputMode, placeholder, description }) => (
          <Controller
            key={name}
            name={name}
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor={`product-${name}`}>{label}</FieldLabel>
                <Input
                  {...field}
                  id={`product-${name}`}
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
        ))}
        {errors.root?.server && <FieldError>{errors.root.server.message}</FieldError>}
        <div className="flex gap-3">
          {/* isSubmitSuccessful keeps it disabled while navigating away, so it can't be sent twice. */}
          <Button
            type="submit"
            disabled={isSubmitting || isSubmitSuccessful || (product !== undefined && !isDirty)}
          >
            {isSubmitting ? 'Saving…' : product ? 'Save changes' : 'Create product'}
          </Button>
          <Link
            href={product ? `/admin/products/${product.id}` : '/admin/products'}
            className={buttonVariants({ variant: 'outline' })}
          >
            Cancel
          </Link>
        </div>
      </FieldGroup>
    </form>
  )
}
