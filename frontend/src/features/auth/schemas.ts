import { z } from 'zod'

// Mirrors backend auth.schemas.ts: trim and lowercase before validating the email.
const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address').max(255))

// No min(8) on login: older accounts must still log in if the policy tightens.
export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required').max(128),
})

export const registerSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(100),
    email,
    password: z.string().min(8, 'Password must be at least 8 characters').max(128),
    // Frontend only: never sent to the backend.
    confirmPassword: z.string(),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })

export type LoginInput = z.output<typeof loginSchema>
export type RegisterInput = z.output<typeof registerSchema>
