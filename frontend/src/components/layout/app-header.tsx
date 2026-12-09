'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { homePathFor } from '@/features/auth/paths'
import { useLogout } from '@/features/auth/queries'
import { type Role, type User, UserRole } from '@/features/auth/types'
import { cn } from '@/lib/utils'

type NavItem = { href: string; label: string }

const NAV_ITEMS: Record<Role, NavItem[]> = {
  [UserRole.CUSTOMER]: [{ href: '/my-events', label: 'My events' }],
  [UserRole.STAFF]: [{ href: '/manage/events', label: 'Event queue' }],
  [UserRole.ADMIN]: [
    { href: '/manage/events', label: 'Event queue' },
    { href: '/admin/products', label: 'Products' },
  ],
}

const ROLE_LABELS: Record<Role, string> = {
  [UserRole.CUSTOMER]: 'Customer',
  [UserRole.STAFF]: 'Staff',
  [UserRole.ADMIN]: 'Admin',
}

export function AppHeader({ user }: { user: User }) {
  const pathname = usePathname()
  const logout = useLogout()

  return (
    <header className="flex h-14 items-center gap-6 border-b px-6">
      <Link href={homePathFor(user.role)} className="font-semibold">
        CrowdSafe
      </Link>
      <nav className="flex gap-4 text-sm">
        {NAV_ITEMS[user.role].map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`)
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'text-muted-foreground hover:text-foreground',
                active && 'font-medium text-foreground',
              )}
            >
              {item.label}
            </Link>
          )
        })}
      </nav>
      <div className="ml-auto flex items-center gap-3 text-sm">
        <span>{user.name}</span>
        <Badge variant="secondary">{ROLE_LABELS[user.role]}</Badge>
        {logout.isError && <span className="text-destructive">Couldn&apos;t log out</span>}
        <Button
          variant="ghost"
          size="sm"
          onClick={() => logout.mutate()}
          disabled={logout.isPending}
        >
          Log out
        </Button>
      </div>
    </header>
  )
}
