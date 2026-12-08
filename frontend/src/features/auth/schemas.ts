import { z } from 'zod'

// Mirrors backend loginSchema. No min(8): older accounts must still log in if the policy tightens.
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address').max(255)),
  password: z.string().min(1, 'Password is required').max(128),
})

export type LoginInput = z.output<typeof loginSchema>
