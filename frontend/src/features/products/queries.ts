'use client'

import {
  keepPreviousData,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  createProduct,
  deleteProduct,
  getAvailability,
  getProduct,
  listProducts,
  restoreProduct,
  updateProduct,
} from './api'
import type { AvailabilityParams, ProductInput, ProductListParams } from './types'

// Hierarchical keys: invalidating productKeys.all refreshes every list and detail at once.
export const productKeys = {
  all: ['products'] as const,
  lists: () => [...productKeys.all, 'list'] as const,
  list: (params: ProductListParams) => [...productKeys.lists(), params] as const,
  details: () => [...productKeys.all, 'detail'] as const,
  detail: (id: string) => [...productKeys.details(), id] as const,
  availability: (params: AvailabilityParams | null) =>
    [...productKeys.all, 'availability', params] as const,
}

export function useProducts(params: ProductListParams) {
  return useQuery({
    queryKey: productKeys.list(params),
    queryFn: () => listProducts(params),
    // Keep showing the current page while the next one loads, instead of flashing a skeleton.
    placeholderData: keepPreviousData,
  })
}

/** Free units for these event dates; idle until the dates are valid (params = null). */
export function useAvailability(params: AvailabilityParams | null) {
  return useQuery({
    queryKey: productKeys.availability(params),
    // skipToken = don't fetch yet, and lets TypeScript see params is non-null in the queryFn.
    queryFn: params ? () => getAvailability(params) : skipToken,
    // Keep the old numbers on screen while new dates load, instead of blanking every row.
    placeholderData: keepPreviousData,
  })
}

export function useProduct(id: string) {
  return useQuery({ queryKey: productKeys.detail(id), queryFn: () => getProduct(id) })
}

// The response is a bare Product, not the detail shape (events, reservedPeak), so invalidate
// instead of setQueryData. Not awaited: the page navigates away and refetches on its own.
export function useCreateProduct() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: createProduct,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: productKeys.all }),
  })
}

export function useUpdateProduct() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<ProductInput> }) =>
      updateProduct(id, patch),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: productKeys.all }),
  })
}

export function useDeleteProduct() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: deleteProduct,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: productKeys.all }),
  })
}

export function useRestoreProduct() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: restoreProduct,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: productKeys.all }),
  })
}
