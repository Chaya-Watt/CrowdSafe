import type { RequestHandler } from 'express'
import * as usersService from './users.service.js'

// GET /api/users/staff
export const listStaff: RequestHandler = async (_req, res) => {
  // Already only { id, name, role }: no email, nothing else to strip.
  res.json({ data: await usersService.listStaff() })
}
