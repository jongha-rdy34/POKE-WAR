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
    // The first-run tutorial (playtest-4 U4) is marked as seen and the title (playtest-5 T1) is off;
    // e2e/tutorial.spec.ts and e2e/title.spec.ts start clean.
    storageState: { cookies: [], origins: [{ origin: 'http://localhost:4173', localStorage: [{ name: 'poke-war:tutorial-seen', value: '1' }, { name: 'poke-war:title', value: 'off' }] }] },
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
