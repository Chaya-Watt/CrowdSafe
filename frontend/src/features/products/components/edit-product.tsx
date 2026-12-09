'use client'

import { useProduct } from '../queries'
import { ProductForm } from './product-form'
import { ProductFormSkeleton } from './product-form-skeleton'
import { ProductLoadError } from './product-load-error'

export function EditProduct({ id }: { id: string }) {
  const { data: product, error, isPending } = useProduct(id)

  if (isPending) return <ProductFormSkeleton />
  if (error) return <ProductLoadError error={error} />
  // Defaults are read once: a background refetch must not wipe what the admin is typing.
  return <ProductForm product={product} />
}
