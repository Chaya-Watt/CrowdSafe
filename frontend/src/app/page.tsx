import { redirect } from 'next/navigation'

// proxy.ts normally redirects "/" by role before this renders; this is only a fallback.
export default function Home() {
  redirect('/login')
}
