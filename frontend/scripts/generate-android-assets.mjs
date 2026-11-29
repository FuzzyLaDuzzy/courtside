// Replaces Capacitor's default launcher icons and splash images with Courtside's,
// keeping every file's original pixel size. Run after `npx cap add android`:
//   node scripts/generate-android-assets.mjs
import { readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { BRAND, ball, gradient } from './brand.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const res = path.resolve(here, '../android/app/src/main/res')
const { solid: ADAPTIVE_BG, canvas: CANVAS } = BRAND

const svgFor = {
  // Legacy square icon: the rounded brand mark.
  ic_launcher: () => `<svg viewBox="0 0 32 32">${gradient()}<rect width="32" height="32" rx="7" fill="url(#g)"/>${ball()}</svg>`,
  // Legacy round icon.
  ic_launcher_round: () => `<svg viewBox="0 0 32 32">${gradient()}<circle cx="16" cy="16" r="16" fill="url(#g)"/>
    <g transform="translate(16 16) scale(0.9) translate(-16 -16)">${ball()}</g></svg>`,
  // Adaptive foreground (108dp canvas, ~66dp safe zone); the background is a colour resource.
  ic_launcher_foreground: () => `<svg viewBox="0 0 32 32">
    <g transform="translate(16 16) scale(0.62) translate(-16 -16)">${ball(2.4)}</g></svg>`,
  // Splash: dark canvas with the mark centred.
  splash: (w, h) => {
    const size = Math.min(w, h) * 0.3
    const x = (w - size) / 2
    const y = (h - size) / 2
    return `<svg viewBox="0 0 ${w} ${h}">${gradient()}<rect width="${w}" height="${h}" fill="${CANVAS}"/>
      <svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 32 32">
        <rect width="32" height="32" rx="9" fill="url(#g)"/>${ball()}</svg></svg>`
  },
}

/** Width and height from a PNG's IHDR chunk. */
async function pngSize(file) {
  const buf = await readFile(file)
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
}

async function* pngs(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) yield* pngs(full)
    else if (entry.name.endsWith('.png')) yield full
  }
}

const browser = await chromium.launch()
const page = await browser.newPage()
let count = 0
for await (const file of pngs(res)) {
  const kind = path.basename(file, '.png')
  const render = svgFor[kind]
  if (!render) continue
  const { width, height } = await pngSize(file)
  const svg = render(width, height).replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" `)
  await page.setViewportSize({ width, height })
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`)
  await page.screenshot({ path: file, omitBackground: kind !== 'splash' })
  count++
}
await browser.close()

const colors = path.join(res, 'values', 'ic_launcher_background.xml')
await writeFile(
  colors,
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${ADAPTIVE_BG}</color>\n</resources>\n`,
)
console.log(`wrote ${count} images and the adaptive icon background (${ADAPTIVE_BG})`)
