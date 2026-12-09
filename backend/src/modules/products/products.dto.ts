// Pick fields explicitly so new DB columns never leak into the API by accident.
import type { Event, EventProductItem, Product } from '../../generated/prisma/client.js'

export type ProductDto = Pick<
  Product,
  'id' | 'name' | 'totalStock' | 'isActive' | 'imageUrl' | 'createdAt' | 'updatedAt'
> & {
  /** Decimal as a string with 2 places, e.g. "45000.00" (JSON numbers are floats). */
  unitPrice: string
}

export const toProductDto = (product: Product): ProductDto => ({
  id: product.id,
  name: product.name,
  totalStock: product.totalStock,
  unitPrice: product.unitPrice.toFixed(2),
  isActive: product.isActive,
  imageUrl: product.imageUrl,
  createdAt: product.createdAt,
  updatedAt: product.updatedAt,
})

type ProductEventFields = Pick<
  Event,
  'id' | 'name' | 'status' | 'prepareStartAt' | 'startAt' | 'endAt' | 'returnDueAt'
>

/** One row of the query in getProduct: an item and the event it belongs to. */
export type ProductEventRow = Pick<EventProductItem, 'quantity'> & { event: ProductEventFields }

/** An event that uses the product, flattened for the admin product page. */
export type ProductEventDto = ProductEventFields & Pick<EventProductItem, 'quantity'>

export const toProductEventDto = ({ quantity, event }: ProductEventRow): ProductEventDto => ({
  id: event.id,
  name: event.name,
  status: event.status,
  prepareStartAt: event.prepareStartAt,
  startAt: event.startAt,
  endAt: event.endAt,
  returnDueAt: event.returnDueAt,
  quantity,
})
