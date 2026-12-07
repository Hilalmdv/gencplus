import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Run the tests far from Baku, so any date that leaks the computer's own time zone shows up.
process.env.TZ = 'America/New_York'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.{ts,tsx}'],
    setupFiles: ['test/setup.ts'],
  },
})
