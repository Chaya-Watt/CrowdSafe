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

/** The staff status actions without a form: POST /api/events/:id/<path>. */
export type StaffActionPath =
  'start-review' | 'approve' | 'prepare' | 'deploy' | 'await-return' | 'mark-overdue'

/**
 * Runs a staff status action. The backend re-checks who may do it, the status and the dates.
 * @throws ApiError 409 INSUFFICIENT_STOCK on approve (details.items: StockWarning[]),
 *   STATUS_CHANGED (someone acted first), TOO_EARLY.
 */
export async function runStaffAction(id: string, path: StaffActionPath): Promise<EventDetail> {
  const { data } = await apiFetch<ApiResponse<EventDetail>>(`${eventPath(id)}/${path}`, {
    method: 'POST',
  })
  return data
}

export async function rejectEvent(id: string, reason: string): Promise<EventDetail> {
  const { data } = await apiFetch<ApiResponse<EventDetail>>(`${eventPath(id)}/reject`, {
    method: 'POST',
    body: { reason },
  })
  return data
}

export async function returnEvent(id: string, note?: string): Promise<EventDetail> {
  const { data } = await apiFetch<ApiResponse<EventDetail>>(`${eventPath(id)}/return`, {
    method: 'POST',
    body: { note },
  })
  return data
}

export type ScheduleChange = { prepDays?: number; returnDueAt?: string }

/** Moves the reservation window. @throws ApiError 409 INSUFFICIENT_STOCK for an approved event. */
export async function updateSchedule(id: string, change: ScheduleChange): Promise<EventDetail> {
  const { data } = await apiFetch<ApiResponse<EventDetail>>(`${eventPath(id)}/schedule`, {
    method: 'PATCH',
    body: change,
  })
  return data
}

/** Admin only: hands the event to another staff member or admin. */
export async function assignEvent(id: string, staffId: string): Promise<EventDetail> {
  const { data } = await apiFetch<ApiResponse<EventDetail>>(`${eventPath(id)}/assignee`, {
    method: 'PATCH',
    body: { staffId },
  })
  return data
}
