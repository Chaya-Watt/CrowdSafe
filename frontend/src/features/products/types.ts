// DTOs from the backend (backend/src/modules/products/products.dto.ts).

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

export type ProductListParams = {
  page: number
  pageSize: number
  q?: string
  /** Admin only: also list soft-deleted products. */
  includeInactive?: boolean
}
