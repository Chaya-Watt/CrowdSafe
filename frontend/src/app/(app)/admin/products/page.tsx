import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { buttonVariants } from '@/components/ui/button'
import { ProductList } from '@/features/products/components/product-list'
import { ProductListSkeleton } from '@/features/products/components/product-list-skeleton'

export const metadata: Metadata = { title: 'Products' }

export default function AdminProductsPage() {
  return (
    <main className="flex flex-col gap-6 p-8">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Products</h1>
        <Link href="/admin/products/new" className={buttonVariants()}>
          Add product
        </Link>
      </div>
      {/* ProductList reads the URL (useSearchParams), so it must render inside Suspense. */}
      <Suspense fallback={<ProductListSkeleton />}>
        <ProductList />
      </Suspense>
    </main>
  )
}
