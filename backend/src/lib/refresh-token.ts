// Refresh tokens are opaque random strings; only their SHA-256 is stored.
// A fast hash is fine here because 256 random bits can't be brute-forced, and it allows lookup by equality.
import { createHash, randomBytes } from 'node:crypto'

/** Hex SHA-256 (64 chars, matches refresh_tokens.token_hash). */
export const hashRefreshToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex')

export const generateRefreshToken = (): { token: string; tokenHash: string } => {
  const token = randomBytes(32).toString('base64url')
  return { token, tokenHash: hashRefreshToken(token) }
}
