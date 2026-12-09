'use client'

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'
import { productKeys } from '@/features/products/queries'
import {
  assignEvent,
  cancelEvent,
  createEvent,
  deleteEvent,
  getEvent,
  listEvents,
  rejectEvent,
  returnEvent,
  runStaffAction,
  submitEvent,
  updateEvent,
  updateSchedule,
  type ScheduleChange,
  type StaffActionPath,
} from './api'
import type { EventInput, EventListParams } from './types'

export const eventKeys = {
  all: ['events'] as const,
  lists: () => [...eventKeys.all, 'list'] as const,
  list: (params: EventListParams) => [...eventKeys.lists(), params] as const,
  details: () => [...eventKeys.all, 'detail'] as const,
  detail: (id: string) => [...eventKeys.details(), id] as const,
}

export function useEvents(params: EventListParams) {
  return useQuery({
    queryKey: eventKeys.list(params),
    queryFn: () => listEvents(params),
    placeholderData: keepPreviousData,
  })
}

export function useEvent(id: string) {
  return useQuery({ queryKey: eventKeys.detail(id), queryFn: () => getEvent(id) })
}

// Events change product availability too (cancelling an approved event frees stock).
// Not awaited: the caller navigates or re-renders, and active queries refetch on their own.
// Mutations on an existing event invalidate onSettled, not onSuccess: a 409 (someone changed the
// status first, too late to submit) means the page is stale, so it must refetch on errors too.
function invalidateEvents(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: eventKeys.all })
  void queryClient.invalidateQueries({ queryKey: productKeys.all })
}

export function useCreateEvent() {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn: createEvent, onSuccess: () => invalidateEvents(queryClient) })
}

export function useUpdateEvent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: EventInput }) => updateEvent(id, input),
    onSettled: () => invalidateEvents(queryClient),
  })
}

export function useDeleteEvent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: deleteEvent,
    onSuccess: (_, id) => {
      // Drop the detail instead of refetching it: it would only 404 now.
      queryClient.removeQueries({ queryKey: eventKeys.detail(id) })
    },
    onSettled: () => invalidateEvents(queryClient),
  })
}

export function useSubmitEvent() {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn: submitEvent, onSettled: () => invalidateEvents(queryClient) })
}

export function useCancelEvent() {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn: cancelEvent, onSettled: () => invalidateEvents(queryClient) })
}

export function useStaffAction() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, path }: { id: string; path: StaffActionPath }) => runStaffAction(id, path),
    onSettled: () => invalidateEvents(queryClient),
  })
}

export function useRejectEvent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => rejectEvent(id, reason),
    onSettled: () => invalidateEvents(queryClient),
  })
}

export function useReturnEvent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, note }: { id: string; note?: string }) => returnEvent(id, note),
    onSettled: () => invalidateEvents(queryClient),
  })
}

export function useUpdateSchedule() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, change }: { id: string; change: ScheduleChange }) =>
      updateSchedule(id, change),
    onSettled: () => invalidateEvents(queryClient),
  })
}

export function useAssignEvent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, staffId }: { id: string; staffId: string }) => assignEvent(id, staffId),
    onSettled: () => invalidateEvents(queryClient),
  })
}
