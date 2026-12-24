// Writes public/favicon.svg and renders the PWA icons from the brand mark with
// Playwright's Chromium. Run: npm run icons
import { writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { ball, fullBleedSvg, markSvg } from './brand.mjs'

const publicDir = new URL('../public/', import.meta.url)
const fileOf = (name) => new URL(name, publicDir).pathname.replace(/^\/([A-Za-z]:)/, '$1')

await writeFile(new URL('favicon.svg', publicDir), `${markSvg()}\n`)
console.log('wrote favicon.svg')

const badgeSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="5 5 22 22">${ball()}</svg>`
const ICONS = [
  { file: 'pwa-64x64.png', size: 64, svg: markSvg(), transparent: true },
  { file: 'pwa-192x192.png', size: 192, svg: markSvg(), transparent: true },
  { file: 'pwa-512x512.png', size: 512, svg: markSvg(), transparent: true },
  // Maskable: keep the ball inside the central 80% safe zone.
  { file: 'maskable-icon-512x512.png', size: 512, svg: fullBleedSvg(0.78), transparent: false },
  // Android's status bar keeps only the shape (alerts).
  { file: 'badge-96x96.png', size: 96, svg: badgeSvg, transparent: true },
  { file: 'apple-touch-icon-180x180.png', size: 180, svg: fullBleedSvg(0.92), transparent: false },
]

const browser = await chromium.launch()
const page = await browser.newPage()
for (const icon of ICONS) {
  await page.setViewportSize({ width: icon.size, height: icon.size })
  const sized = icon.svg.replace('<svg ', `<svg width="${icon.size}" height="${icon.size}" `)
  await page.setContent(`<html><body style="margin:0;background:transparent">${sized}</body></html>`)
  await page.screenshot({ path: fileOf(icon.file), omitBackground: icon.transparent })
  console.log('wrote', icon.file)
}
await browser.close()
