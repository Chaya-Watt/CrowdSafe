import { apiFetch, type ApiResponse, type PaginatedResponse } from '@/lib/api'
import type { EventDetail, EventInput, EventListParams, EventSummary, StockWarning } from './types'

export function listEvents({
  page,
  pageSize,
  ...filters
}: EventListParams): Promise<PaginatedResponse<EventSummary>> {
  const search = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
  for (const [key, value] of Object.entries(filters)) {
    if (value) search.set(key, value)
  }
  return apiFetch(`/api/events?${search}`)
}

// The id comes from the page URL: encoding it keeps "../" from reaching another endpoint.
const eventPath = (id: string) => `/api/events/${encodeURIComponent(id)}`

export async function getEvent(id: string): Promise<EventDetail> {
  const { data } = await apiFetch<ApiResponse<EventDetail>>(eventPath(id))
  return data
}

/** Creates a DRAFT. @throws ApiError 409 PRODUCT_UNAVAILABLE if a product was deleted meanwhile. */
export async function createEvent(input: EventInput): Promise<EventDetail> {
  const { data } = await apiFetch<ApiResponse<EventDetail>>('/api/events', {
    method: 'POST',
    body: input,
  })
  return data
}

/** Replaces the whole event (DRAFT, SUBMITTED, REJECTED); a submitted one gets today's prices. */
export async function updateEvent(id: string, input: EventInput): Promise<EventDetail> {
  const { data } = await apiFetch<ApiResponse<EventDetail>>(eventPath(id), {
    method: 'PATCH',
    body: input,
  })
  return data
}

/** Hard delete, DRAFT only (other statuses cancel instead). */
export async function deleteEvent(id: string): Promise<void> {
  await apiFetch<void>(eventPath(id), { method: 'DELETE' })
}

export type SubmitResult = { event: EventDetail; warnings: StockWarning[] }

/**
 * DRAFT/REJECTED → SUBMITTED. Short stock comes back as warnings, not an error.
 * @throws ApiError 409 TOO_LATE (preparation date passed), PRODUCT_UNAVAILABLE, STATUS_CHANGED.
 */
export async function submitEvent(id: string): Promise<SubmitResult> {
  const { data, warnings } = await apiFetch<
    ApiResponse<EventDetail> & { warnings: StockWarning[] }
  >(`${eventPath(id)}/submit`, { method: 'POST' })
  return { event: data, warnings }
}

export async function cancelEvent(id: string): Promise<EventDetail> {
  const { data } = await apiFetch<ApiResponse<EventDetail>>(`${eventPath(id)}/cancel`, {
    method: 'POST',
  })
  return data
}
