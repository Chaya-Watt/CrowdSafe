import { ApiError } from '@/lib/api'
import type { StockWarning } from './types'

function isShortageList(value: unknown): value is StockWarning[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item: unknown) =>
        typeof item === 'object' && item !== null && 'productName' in item && 'available' in item,
    )
  )
}

/**
 * "CCTV Kit: 1 free, 3 needed; …" for a 409 INSUFFICIENT_STOCK (approve, schedule change),
 * or undefined for any other error.
 */
export function describeShortage(error: unknown): string | undefined {
  if (!(error instanceof ApiError) || error.code !== 'INSUFFICIENT_STOCK') return undefined
  const items: unknown =
    typeof error.details === 'object' && error.details !== null && 'items' in error.details
      ? error.details.items
      : undefined
  if (!isShortageList(items)) return undefined
  return items.map((i) => `${i.productName}: ${i.available} free, ${i.requested} needed`).join('; ')
}
