import { apiFetch, type ApiResponse, type PaginatedResponse } from '@/lib/api'
import type {
  Availability,
  AvailabilityParams,
  Product,
  ProductDetail,
  ProductInput,
  ProductListParams,
  ProductPatch,
} from './types'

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

// Declared before /:id on the backend, so "availability" isn't read as an id.
export function getAvailability({
  startAt,
  endAt,
  prepDays,
}: AvailabilityParams): Promise<Availability> {
  const search = new URLSearchParams({ startAt, endAt, prepDays: String(prepDays) })
  return apiFetch(`/api/products/availability?${search}`)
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
export async function updateProduct(id: string, patch: ProductPatch): Promise<Product> {
  const { data } = await apiFetch<ApiResponse<Product>>(productPath(id), {
    method: 'PATCH',
    body: patch,
  })
  return data
}

/** Soft delete (idempotent). @throws ApiError 409 PRODUCT_IN_USE while an active event uses it. */
export async function deleteProduct(id: string): Promise<void> {
  await apiFetch<void>(productPath(id), { method: 'DELETE' })
}

export function restoreProduct(id: string): Promise<Product> {
  return updateProduct(id, { isActive: true })
}
