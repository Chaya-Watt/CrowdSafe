// Pick fields explicitly so new DB columns never leak into the API by accident.
import type { User } from '../../generated/prisma/client.js'

export type UserDto = Pick<User, 'id' | 'email' | 'name' | 'role'>

export const toUserDto = (user: UserDto): UserDto => ({
  id: user.id,
  email: user.email,
  name: user.name,
  role: user.role,
})
