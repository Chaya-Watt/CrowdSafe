// Money crosses the API as a decimal string ("1500.10"), never a JSON number (a float).
import { z } from 'zod'

/** Fits decimal(12,2): up to 10 digits before the point, up to 2 after. Pass the string to Prisma as-is. */
export const moneyString = z
  .string()
  .trim()
  .regex(/^\d{1,10}(\.\d{1,2})?$/, 'Must be an amount like 1500 or 1500.50')
