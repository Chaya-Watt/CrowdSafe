import Link from 'next/link'
import { ApiError } from '@/lib/api'
import { getErrorMessage } from '@/lib/form-errors'

/** Shown when a product page can't load its product. */
export function ProductLoadError({ error }: { error: Error }) {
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
