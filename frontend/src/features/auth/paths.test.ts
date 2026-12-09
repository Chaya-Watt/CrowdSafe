import { describe, expect, it } from 'vitest'
import { canAccess, homePathFor, isGuestOnlyPath, safeNextPath } from './paths'
import { UserRole } from './types'

const { CUSTOMER, STAFF, ADMIN } = UserRole

describe('canAccess', () => {
  it.each([
    [CUSTOMER, '/my-events', true],
    [CUSTOMER, '/my-events/123/edit', true],
    [CUSTOMER, '/manage/events', false],
    [CUSTOMER, '/admin/products', false],
    [STAFF, '/manage/events', true],
    [STAFF, '/my-events', false],
    [STAFF, '/admin/products', false],
    [ADMIN, '/manage/events/123', true],
    [ADMIN, '/admin/products/new', true],
    [ADMIN, '/my-events', false],
  ] as const)('%s on %s → %s', (role, pathname, expected) => {
    expect(canAccess(role, pathname)).toBe(expected)
  })

  it('matches whole path segments, not string prefixes', () => {
    // '/administrator' is not under '/admin', so no rule applies and every role may open it.
    expect(canAccess(CUSTOMER, '/administrator')).toBe(true)
    expect(canAccess(STAFF, '/my-events-archive')).toBe(true)
  })

  it('allows paths outside the role prefixes for every role', () => {
    expect(canAccess(CUSTOMER, '/403')).toBe(true)
    expect(canAccess(STAFF, '/')).toBe(true)
  })
})

describe('isGuestOnlyPath', () => {
  it.each([
    ['/login', true],
    ['/register', true],
    ['/login/anything', true],
    ['/loginx', false],
    ['/my-events', false],
  ])('%s → %s', (pathname, expected) => {
    expect(isGuestOnlyPath(pathname)).toBe(expected)
  })
})

describe('homePathFor', () => {
  it('sends customers to their events and staff/admins to the queue', () => {
    expect(homePathFor(CUSTOMER)).toBe('/my-events')
    expect(homePathFor(STAFF)).toBe('/manage/events')
    expect(homePathFor(ADMIN)).toBe('/manage/events')
  })
})

describe('safeNextPath', () => {
  it('keeps a same-origin path the role may open, with its query string', () => {
    expect(safeNextPath('/my-events/123', CUSTOMER)).toBe('/my-events/123')
    expect(safeNextPath('/manage/events?status=SUBMITTED', STAFF)).toBe(
      '/manage/events?status=SUBMITTED',
    )
  })

  it('falls back to the home page when next is missing or not a path', () => {
    expect(safeNextPath(null, CUSTOMER)).toBe('/my-events')
    expect(safeNextPath('', STAFF)).toBe('/manage/events')
    expect(safeNextPath('my-events', CUSTOMER)).toBe('/my-events')
  })

  // Open redirect attempts: every one must stay on our site.
  it.each([
    ['absolute URL', 'https://evil.com'],
    ['protocol-relative', '//evil.com'],
    ['backslash, read by browsers as //', '/\\evil.com'],
    ['dot segments that normalise to //', '/..//evil.com'],
    ['tab stripped by the URL parser', '/\t/evil.com'],
    ['javascript: URL', 'javascript:alert(1)'],
  ])('rejects %s', (_, next) => {
    expect(safeNextPath(next, CUSTOMER)).toBe('/my-events')
  })

  it('rejects paths the role may not open, including ones hidden behind dot segments', () => {
    expect(safeNextPath('/admin/products', STAFF)).toBe('/manage/events')
    expect(safeNextPath('/my-events/../manage/events', CUSTOMER)).toBe('/my-events')
  })

  it('does not send a signed-in user back to a guest-only page', () => {
    expect(safeNextPath('/login', CUSTOMER)).toBe('/my-events')
    expect(safeNextPath('/register', ADMIN)).toBe('/manage/events')
  })
})
