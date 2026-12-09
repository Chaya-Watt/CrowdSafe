// DTOs from the backend (backend/src/modules/products/products.dto.ts).
import type { EventStatusValue } from '@/features/events/types'

export type Product = {
  id: string
  name: string
  totalStock: number
  /** Decimal string, e.g. "45000.00". */
  unitPrice: string
  isActive: boolean
  imageUrl: string | null
  createdAt: string
  updatedAt: string
}

/** An event holding this product (toProductEventDto). Dates are ISO strings. */
export type ProductEvent = {
  id: string
  name: string
  status: EventStatusValue
  prepareStartAt: string
  startAt: string
  endAt: string
  returnDueAt: string
  quantity: number
}

export type ProductDetail = Product & {
  /** Most units held at the same time from now on: totalStock can't go below this. */
  reservedPeak: number
  events: ProductEvent[]
}

/** Body of POST /api/products; PATCH takes any subset of it. */
export type ProductInput = {
  name: string
  totalStock: number
  unitPrice: string
  /** null clears the image. */
  imageUrl: string | null
}

/** Body of PATCH /api/products/:id. isActive only restores: deleting goes through DELETE. */
export type ProductPatch = Partial<ProductInput> & { isActive?: true }

/** Query of GET /api/products/availability: the event's dates, not the reservation window. */
export type AvailabilityParams = { startAt: string; endAt: string; prepDays: number }

/**
 * Free units per active product for an event with these dates. A preview only: another event
 * can be approved before this one, so the real check happens at approval.
 */
export type Availability = {
  data: { productId: string; available: number }[]
  /** The reservation window the backend computed (preparation start → return due). */
  meta: { from: string; to: string }
}

export type ProductListParams = {
  page: number
  pageSize: number
  q?: string
  /** Admin only: also list soft-deleted products. */
  includeInactive?: boolean
}
