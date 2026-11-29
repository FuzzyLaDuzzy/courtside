import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, devices } from '@playwright/test'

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

export default defineConfig({
  testDir: './e2e',
  testIgnore: ['**/screenshots.spec.ts'],
  fullyParallel: true,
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
  webServer: [
    {
      command: `"${python}" -m uvicorn app.main:app --host 127.0.0.1 --port ${API_PORT}`,
      cwd: backend,
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      env: { COURTSIDE_FIXTURES_DIR: path.join(backend, 'tests', 'fixtures') },
      reuseExistingServer: !CI,
      timeout: 60_000,
    },
    {
      command: `npx vite build && npx vite preview --host 127.0.0.1 --port ${WEB_PORT} --strictPort`,
      cwd: here,
      url: `http://127.0.0.1:${WEB_PORT}`,
      env: { COURTSIDE_API: `http://127.0.0.1:${API_PORT}` },
      reuseExistingServer: !CI,
      timeout: 180_000,
    },
  ],
})
