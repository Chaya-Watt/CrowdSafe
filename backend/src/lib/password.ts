import { randomUUID } from 'node:crypto'
import { hash, verify } from '@node-rs/argon2'

// OWASP minimum for argon2id, pinned so a library upgrade can't change them silently.
// The algorithm itself defaults to Argon2id (its enum is a const enum, not importable with isolatedModules).
const ARGON2_OPTIONS = {
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const

export const hashPassword = (plain: string): Promise<string> => hash(plain, ARGON2_OPTIONS)

export const verifyPassword = (passwordHash: string, plain: string): Promise<boolean> =>
  verify(passwordHash, plain)

const dummyHash = hashPassword(randomUUID())

/**
 * Runs argon2 even when there is no user (and returns false), so response time
 * can't reveal which emails are registered.
 */
export const verifyPasswordOrDummy = async (
  passwordHash: string | null | undefined,
  plain: string,
): Promise<boolean> => {
  if (passwordHash) return verifyPassword(passwordHash, plain)
  await verifyPassword(await dummyHash, plain)
  return false
}
