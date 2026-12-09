import { apiFetch, type PaginatedResponse } from '@/lib/api'
import type { Product, ProductListParams } from './types'

export function listProducts({
  page,
  pageSize,
  q,
  includeInactive,
}: ProductListParams): Promise<PaginatedResponse<Product>> {
  const search = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
  if (q) search.set('q', q)
  if (includeInactive) search.set('includeInactive', 'true')
  return apiFetch(`/api/products?${search}`)
}
