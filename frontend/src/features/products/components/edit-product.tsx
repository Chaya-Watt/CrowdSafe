'use client'

import Link from 'next/link'
import { ApiError } from '@/lib/api'
import { getErrorMessage } from '@/lib/form-errors'
import { useProduct } from '../queries'
import { ProductForm } from './product-form'
import { ProductFormSkeleton } from './product-form-skeleton'

export function EditProduct({ id }: { id: string }) {
  const { data: product, error, isPending } = useProduct(id)

  if (isPending) return <ProductFormSkeleton />
  if (error) {
    // 400 = the id isn't a UUID, which can't match a product either.
    const missing = error instanceof ApiError && (error.status === 404 || error.status === 400)
    return (
      <div className="flex flex-col items-start gap-3">
        <p role="alert" className="text-sm text-destructive">
          {missing ? 'Product not found.' : getErrorMessage(error)}
        </p>
        <Link href="/admin/products" className="text-sm underline underline-offset-4">
          Back to products
        </Link>
      </div>
    )
  }
  // Defaults are read once: a background refetch must not wipe what the admin is typing.
  return <ProductForm product={product} />
}
