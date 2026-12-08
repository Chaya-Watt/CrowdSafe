import type { NextConfig } from 'next'

// Rewrites are resolved at build time, so set BACKEND_URL before `next build` when deploying.
// No throw when missing: `next typegen` (typecheck) also loads this in the production-build phase.
const backendUrl = new URL(process.env.BACKEND_URL ?? 'http://localhost:4000').origin

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  // Same-origin proxy to Express: keeps auth cookies first-party (see docs/notes.md §15).
  rewrites() {
    return [{ source: '/api/:path*', destination: `${backendUrl}/api/:path*` }]
  },
}

export default nextConfig
