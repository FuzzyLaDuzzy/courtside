// Renders the app icons from the brand mark (public/favicon.svg) with Playwright's Chromium.
// Run: npm run icons
import { readFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const markSvg = await readFile(new URL('../public/favicon.svg', import.meta.url), 'utf8')

const GRADIENT = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="#ffb23e"/><stop offset="1" stop-color="#ff5a1f"/></linearGradient></defs>`
const BALL = `<g fill="none" stroke="#1a0b02" stroke-width="2" stroke-linecap="round">
  <circle cx="16" cy="16" r="9"/>
  <path d="M7 16h18M16 7v18M10.2 9.6c2.6 2.4 2.6 10.4 0 12.8M21.8 9.6c-2.6 2.4-2.6 10.4 0 12.8"/></g>`

/** Edge-to-edge square for platforms that apply their own mask (Android adaptive icons, iOS). */
const fullBleed = (scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${GRADIENT}
  <rect width="32" height="32" fill="url(#g)"/>
  <g transform="translate(16 16) scale(${scale}) translate(-16 -16)">${BALL}</g></svg>`

const ICONS = [
  { file: 'pwa-64x64.png', size: 64, svg: markSvg, transparent: true },
  { file: 'pwa-192x192.png', size: 192, svg: markSvg, transparent: true },
  { file: 'pwa-512x512.png', size: 512, svg: markSvg, transparent: true },
  // Maskable: keep the ball inside the central 80% safe zone.
  { file: 'maskable-icon-512x512.png', size: 512, svg: fullBleed(0.78), transparent: false },
  { file: 'apple-touch-icon-180x180.png', size: 180, svg: fullBleed(0.92), transparent: false },
]

const browser = await chromium.launch()
const page = await browser.newPage()
for (const icon of ICONS) {
  await page.setViewportSize({ width: icon.size, height: icon.size })
  const sized = icon.svg.replace('<svg ', `<svg width="${icon.size}" height="${icon.size}" `)
  await page.setContent(`<html><body style="margin:0;background:transparent">${sized}</body></html>`)
  await page.screenshot({
    path: new URL(`../public/${icon.file}`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
    omitBackground: icon.transparent,
  })
  console.log('wrote', icon.file)
}
await browser.close()
