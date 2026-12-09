import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { ProductDetailSkeleton } from '@/features/products/components/product-detail-skeleton'
import { ProductDetailView } from '@/features/products/components/product-detail-view'

export const metadata: Metadata = { title: 'Product' }

export default function ProductPage({ params }: PageProps<'/admin/products/[id]'>) {
  return (
    <main className="flex flex-col gap-6 p-8">
      <Link href="/admin/products" className="text-sm text-muted-foreground hover:underline">
        ← Products
      </Link>
      {/* params is runtime data (no generateStaticParams): read it inside Suspense. */}
      <Suspense fallback={<ProductDetailSkeleton />}>
        {params.then(({ id }) => (
          <ProductDetailView id={id} />
        ))}
      </Suspense>
    </main>
  )
}
