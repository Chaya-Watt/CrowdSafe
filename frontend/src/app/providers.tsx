'use client'

import {
  hashKey,
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { Toaster } from '@/components/ui/toast'
import { authKeys } from '@/features/auth/queries'
import { isUnauthorized } from '@/features/auth/session'
import { ApiError } from '@/lib/api'

let browserQueryClient: QueryClient | undefined

// One client per server render (no data shared between users), one reused client in the browser.
function getQueryClient(): QueryClient {
  if (typeof window === 'undefined') return makeQueryClient()
  browserQueryClient ??= makeQueryClient()
  return browserQueryClient
}

function makeQueryClient(): QueryClient {
  const meHash = hashKey(authKeys.me)

  // A 401 from any request means the session may be gone: re-check it, and AuthGate decides
  // where to go. Skip useMe's own 401, or invalidating it would refetch in a loop.
  const recheckSession = (error: Error, queryHash?: string) => {
    if (isUnauthorized(error) && queryHash !== meHash) {
      void queryClient.invalidateQueries({ queryKey: authKeys.me })
    }
  }

  const queryClient: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => recheckSession(error, query.queryHash),
    }),
    mutationCache: new MutationCache({ onError: (error) => recheckSession(error) }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // 4xx won't change on retry; only network errors and 5xx might.
        retry: (failureCount, error) =>
          failureCount < 2 &&
          error instanceof ApiError &&
          (error.status === 0 || error.status >= 500),
      },
    },
  })
  return queryClient
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={getQueryClient()}>
      <Toaster>{children}</Toaster>
      <ReactQueryDevtools />
    </QueryClientProvider>
  )
}
