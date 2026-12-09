import { apiFetch, type ApiResponse } from '@/lib/api'
import type { LoginInput, RegisterInput } from './schemas'
import type { User } from './types'

/** Creates a CUSTOMER account. Does not sign in: the backend sets no cookies here. */
export async function register(input: RegisterInput): Promise<User> {
  const { data } = await apiFetch<ApiResponse<User>>('/api/auth/register', {
    method: 'POST',
    body: { name: input.name, email: input.email, password: input.password },
  })
  return data
}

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
