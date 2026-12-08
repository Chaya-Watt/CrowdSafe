import { apiFetch, type ApiResponse } from '@/lib/api'
import type { LoginInput } from './schemas'
import type { User } from './types'

export async function login(input: LoginInput): Promise<User> {
  const { data } = await apiFetch<ApiResponse<User>>('/api/auth/login', {
    method: 'POST',
    body: input,
  })
  return data
}
