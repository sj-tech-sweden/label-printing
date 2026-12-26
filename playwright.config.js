import { defineConfig, devices } from '@playwright/test'

// The demo page in a real browser with a pretend printer: `npm run check:browser`.
const url = 'http://localhost:4198'

export default defineConfig({
  testDir: 'browser',
  testMatch: '*.check.js',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  use: { ...devices['Desktop Chrome'], baseURL: url },
  webServer: {
    command: 'npm run demo:build && npx vite preview demo --port 4198 --strictPort',
    url,
    reuseExistingServer: false,
  },
})
