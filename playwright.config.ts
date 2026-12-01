import { existsSync } from 'node:fs'
import { defineConfig, devices } from '@playwright/test'

// The dev container ships a Chromium build for another Playwright version; use it when present.
// Elsewhere run `npx playwright install chromium` once.
const PREINSTALLED = '/opt/pw-browsers/chromium'

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  fullyParallel: false,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'off',
    ...devices['Desktop Chrome'],
    launchOptions: {
      ...(existsSync(PREINSTALLED) ? { executablePath: PREINSTALLED } : {}),
      // Software WebGL so the Pixi battle view renders in headless CI.
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    },
  },
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
