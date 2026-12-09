'use client'

import { useQuery } from '@tanstack/react-query'
import { listStaff } from './api'

export const userKeys = {
  all: ['users'] as const,
  staff: () => [...userKeys.all, 'staff'] as const,
}

/** Staff and admins, for the queue filter and reassigning. Changes rarely: cache it longer. */
export function useStaff() {
  return useQuery({ queryKey: userKeys.staff(), queryFn: listStaff, staleTime: 5 * 60 * 1000 })
}
