import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, devices, type PlaywrightTestConfig } from '@playwright/test'

/*
 * End-to-end tests run the real stack: the production build (with its service
 * worker) served by `vite preview`, proxying /api to the real FastAPI backend in
 * fixture mode, so every "ESPN" response comes from backend/tests/fixtures.
 */

const here = path.dirname(fileURLToPath(import.meta.url))
const backend = path.resolve(here, '../backend')
const python =
  process.env.COURTSIDE_PYTHON ??
  [path.join(backend, '.venv/Scripts/python.exe'), path.join(backend, '.venv/bin/python')].find((p) => existsSync(p)) ??
  'python'

export const API_PORT = 8799
export const WEB_PORT = 4199
const CI = !!process.env.CI

/**
 * The backend in fixture mode plus the built frontend. Tests run with the "fake"
 * AI provider, so AI features are on and their answers are predictable.
 */
export function webServers({
  apiPort,
  webPort,
  ai,
}: {
  apiPort: number
  webPort: number
  ai: boolean
}): NonNullable<PlaywrightTestConfig['webServer']> {
  return [
    {
      command: `"${python}" -m uvicorn app.main:app --host 127.0.0.1 --port ${apiPort}`,
      cwd: backend,
      url: `http://127.0.0.1:${apiPort}/api/health`,
      env: {
        COURTSIDE_FIXTURES_DIR: path.join(backend, 'tests', 'fixtures'),
        COURTSIDE_AI_PROVIDER: ai ? 'fake' : '',
        COURTSIDE_AI_ASK_PER_MINUTE: '1000', // every test asks from the same address
      },
      reuseExistingServer: !CI,
      timeout: 60_000,
    },
    {
      command: `npx vite build && npx vite preview --host 127.0.0.1 --port ${webPort} --strictPort`,
      cwd: here,
      url: `http://127.0.0.1:${webPort}`,
      env: { COURTSIDE_API: `http://127.0.0.1:${apiPort}` },
      reuseExistingServer: !CI,
      timeout: 180_000,
    },
  ]
}

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  testIgnore: ['**/screenshots.spec.ts'],
  fullyParallel: true,
  // Several tests run 10,000-season simulations in the browser: leave the machine some headroom.
  workers: CI ? undefined : 4,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    trace: 'retain-on-failure',
    // Each test gets a clean page; the PWA test opts back in.
    serviceWorkers: 'block',
    locale: 'en-US',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: webServers({ apiPort: API_PORT, webPort: WEB_PORT, ai: true }),
})
