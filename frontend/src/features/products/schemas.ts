import { z } from 'zod'
import type { Product, ProductInput } from './types'

// Mirrors backend products.schemas.ts. Form values are strings (what <input> gives);
// the parsed output is the API body.
export const productFormSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(200, 'At most 200 characters'),
  totalStock: z
    .string()
    .trim()
    .min(1, { error: 'Stock is required', abort: true })
    .regex(/^\d+$/, 'Enter a whole number, 0 or more')
    .transform(Number)
    .pipe(z.number().max(1_000_000, 'At most 1,000,000')),
  unitPrice: z
    .string()
    .trim()
    .min(1, { error: 'Price is required', abort: true })
    .regex(/^\d{1,10}(\.\d{1,2})?$/, 'Must be an amount like 1500 or 1500.50'),
  // Empty means "no image" (null), which also clears an existing one on edit.
  imageUrl: z
    .string()
    .trim()
    .max(2048, 'At most 2048 characters')
    .transform((url) => url || null)
    .pipe(z.url({ protocol: /^https$/, error: 'Enter a URL starting with https://' }).nullable()),
})

export type ProductFormValues = z.input<typeof productFormSchema>

export const emptyProductForm: ProductFormValues = {
  name: '',
  totalStock: '',
  unitPrice: '',
  imageUrl: '',
}

export function toProductFormValues(product: Product): ProductFormValues {
  return {
    name: product.name,
    totalStock: String(product.totalStock),
    unitPrice: product.unitPrice,
    imageUrl: product.imageUrl ?? '',
  }
}

/**
 * Keeps only the fields the user changed (react-hook-form's dirtyFields), so a PATCH doesn't
 * overwrite another admin's newer edit of an untouched field with this form's old value.
 */
export function pickChanged(
  values: ProductInput,
  dirtyFields: Partial<Record<keyof ProductInput, boolean>>,
): Partial<ProductInput> {
  return Object.fromEntries(
    Object.entries(values).filter(([key]) => dirtyFields[key as keyof ProductInput]),
  ) as Partial<ProductInput>
}
