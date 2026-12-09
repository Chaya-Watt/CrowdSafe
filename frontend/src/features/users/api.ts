import { apiFetch, type ApiResponse } from '@/lib/api'
import type { StaffMember } from './types'

export async function listStaff(): Promise<StaffMember[]> {
  const { data } = await apiFetch<ApiResponse<StaffMember[]>>('/api/users/staff')
  return data
}
