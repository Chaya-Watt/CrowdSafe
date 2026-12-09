import { apiFetch, type ApiResponse, type PaginatedResponse } from '@/lib/api'
import type { Product, ProductDetail, ProductInput, ProductListParams } from './types'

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

// The id comes from the page URL: encoding it keeps "../" from reaching another endpoint.
const productPath = (id: string) => `/api/products/${encodeURIComponent(id)}`

export async function getProduct(id: string): Promise<ProductDetail> {
  const { data } = await apiFetch<ApiResponse<ProductDetail>>(productPath(id))
  return data
}

export async function createProduct(input: ProductInput): Promise<Product> {
  const { data } = await apiFetch<ApiResponse<Product>>('/api/products', {
    method: 'POST',
    body: input,
  })
  return data
}

/** Send only the fields that changed: the backend locks and re-checks stock only when totalStock is present. */
export async function updateProduct(id: string, patch: Partial<ProductInput>): Promise<Product> {
  const { data } = await apiFetch<ApiResponse<Product>>(productPath(id), {
    method: 'PATCH',
    body: patch,
  })
  return data
}
