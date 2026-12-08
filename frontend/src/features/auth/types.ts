// Mirrors the backend's toUserDto.
export type Role = 'CUSTOMER' | 'STAFF' | 'ADMIN'

export type User = {
  id: string
  email: string
  name: string
  role: Role
}
