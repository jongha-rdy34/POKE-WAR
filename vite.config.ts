import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Relative base so the static build works from any sub-path (e.g. GitHub Pages).
export default defineConfig({
  base: './',
  plugins: [react()],
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      // SPEC Testing Strategy: src/core and src/systems ≥ 80% lines.
      include: ['src/core/**', 'src/systems/**', 'src/content/**'],
      thresholds: { 'src/core/**': { lines: 80 }, 'src/systems/**': { lines: 80 } },
    },
  },
})
