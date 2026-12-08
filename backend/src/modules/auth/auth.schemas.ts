import { z } from 'zod'

// Trim and lowercase before validating; z.email().trim() would validate first and reject " a@b.com".
const email = z.string().trim().toLowerCase().pipe(z.email().max(255))

// max() caps the work argon2 has to do for absurdly long inputs.
const password = z.string().min(8, 'Password must be at least 8 characters').max(128)

export const registerSchema = {
  body: z.object({
    email,
    name: z.string().trim().min(1).max(100),
    password,
    // No role field: self-registration is always CUSTOMER (unknown keys are stripped).
  }),
}

export const loginSchema = {
  body: z.object({
    email,
    // No min(8) here: existing accounts must still log in if the password policy gets stricter.
    password: z.string().min(1, 'Password is required').max(128),
  }),
}

export type RegisterInput = z.output<typeof registerSchema.body>
export type LoginInput = z.output<typeof loginSchema.body>
