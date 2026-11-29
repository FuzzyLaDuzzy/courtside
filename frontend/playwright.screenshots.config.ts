import { defineConfig, devices } from '@playwright/test'
import base from './playwright.config'

/** `npm run screenshots`: regenerates docs/screenshots from the fixture data (motion off, so nothing is caught mid-animation). */
export default defineConfig({
  ...base,
  testIgnore: [],
  testMatch: ['**/screenshots.spec.ts'],
  fullyParallel: false,
  retries: 0,
  reporter: [['list']],
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' } },
    { name: 'phone', use: { ...devices['Pixel 7'], reducedMotion: 'reduce' } },
  ],
})
