// Runtime object (usable in z.enum and comparisons), shaped like the backend's Prisma UserRole.
export const UserRole = {
  CUSTOMER: 'CUSTOMER',
  STAFF: 'STAFF',
  ADMIN: 'ADMIN',
} as const

/** 'CUSTOMER' | 'STAFF' | 'ADMIN' */
export type Role = (typeof UserRole)[keyof typeof UserRole]

// Mirrors the backend's toUserDto.
export type User = {
  id: string
  email: string
  name: string
  role: Role
}
