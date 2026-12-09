import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Reuse the `@/*` alias from tsconfig.json instead of repeating it here.
  resolve: { tsconfigPaths: true },
  test: {
    // Logic-only tests (no components), so plain Node with its built-in fetch/Response is enough.
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Put the real fetch back after each test.
    unstubGlobals: true,
  },
})
