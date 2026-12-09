'use client'

import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { listProducts } from './api'
import type { ProductListParams } from './types'

// Hierarchical keys: invalidating productKeys.all refreshes every list and detail at once.
export const productKeys = {
  all: ['products'] as const,
  lists: () => [...productKeys.all, 'list'] as const,
  list: (params: ProductListParams) => [...productKeys.lists(), params] as const,
}

export function useProducts(params: ProductListParams) {
  return useQuery({
    queryKey: productKeys.list(params),
    queryFn: () => listProducts(params),
    // Keep showing the current page while the next one loads, instead of flashing a skeleton.
    placeholderData: keepPreviousData,
  })
}
