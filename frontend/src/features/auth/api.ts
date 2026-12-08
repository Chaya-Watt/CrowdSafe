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

export async function getMe(): Promise<User> {
  const { data } = await apiFetch<ApiResponse<User>>('/api/auth/me')
  return data
}

export async function logout(): Promise<void> {
  await apiFetch<void>('/api/auth/logout', { method: 'POST' })
}
