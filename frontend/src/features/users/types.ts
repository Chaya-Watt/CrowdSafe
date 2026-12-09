import type { Role } from '@/features/auth/types'

/** GET /api/users/staff: who can be responsible for an event (staff and admins). */
export type StaffMember = { id: string; name: string; role: Role }
