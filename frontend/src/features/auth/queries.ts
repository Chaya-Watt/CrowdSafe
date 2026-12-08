'use client'

import { useMutation, useQuery } from '@tanstack/react-query'
import { getMe, logout } from './api'

export const authKeys = {
  me: ['auth', 'me'] as const,
}

export function useMe() {
  // 5 minutes: name/role rarely change; the backend re-reads the role on every token refresh.
  return useQuery({ queryKey: authKeys.me, queryFn: getMe, staleTime: 5 * 60_000 })
}

export function useLogout() {
  return useMutation({
    mutationFn: logout,
    // Full reload instead of router navigation: drops every cached query and the pages
    // React keeps hidden in <Activity>, so nothing from this session stays in memory.
    onSuccess: () => window.location.replace('/login'),
  })
}
