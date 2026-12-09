import type { Metadata } from 'next'
import { Suspense } from 'react'
import { EditProduct } from '@/features/products/components/edit-product'
import { ProductFormSkeleton } from '@/features/products/components/product-form-skeleton'

export const metadata: Metadata = { title: 'Edit product' }

export default function EditProductPage({ params }: PageProps<'/admin/products/[id]/edit'>) {
  return (
    <main className="flex flex-col gap-6 p-8">
      <h1 className="text-2xl font-semibold">Edit product</h1>
      {/* No generateStaticParams, so params is runtime data: read it inside Suspense
          to keep the heading in the static shell. */}
      <Suspense fallback={<ProductFormSkeleton />}>
        {params.then(({ id }) => (
          <EditProduct id={id} />
        ))}
      </Suspense>
    </main>
  )
}
