import type { Metadata } from 'next'
import { ProductForm } from '@/features/products/components/product-form'

export const metadata: Metadata = { title: 'Add product' }

export default function NewProductPage() {
  return (
    <main className="flex flex-col gap-6 p-8">
      <h1 className="text-2xl font-semibold">Add product</h1>
      <ProductForm />
    </main>
  )
}
