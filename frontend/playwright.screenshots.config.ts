import { defineConfig, devices } from '@playwright/test'
import base, { webServers } from './playwright.config'

// Own ports and no AI: the README shows the app as it runs without a key.
const API_PORT = 8797
const WEB_PORT = 4197

/** `npm run screenshots`: regenerates docs/screenshots from the fixture data (motion off, so nothing is caught mid-animation). */
export default defineConfig({
  ...base,
  testIgnore: [],
  testMatch: ['**/screenshots.spec.ts'],
  fullyParallel: false,
  retries: 0,
  reporter: [['list']],
  use: { ...base.use, baseURL: `http://127.0.0.1:${WEB_PORT}` },
  webServer: webServers({ apiPort: API_PORT, webPort: WEB_PORT, ai: false }),
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' } },
    { name: 'phone', use: { ...devices['Pixel 7'], reducedMotion: 'reduce' } },
  ],
})
