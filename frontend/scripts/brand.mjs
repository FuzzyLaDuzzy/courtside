// Courtside brand mark: the single source for the favicon, PWA icons and
// Android launcher/splash images. Keep src/components/layout/BrandMark.vue in sync.
//
// Gradient chosen so the white seams keep >= 3.75:1 contrast everywhere on it.

export const BRAND = {
  from: '#9466ff',
  to: '#5b2ee6',
  seam: '#ffffff',
  solid: '#7c4dff', // flat fill where a gradient is not possible (Android adaptive background)
  canvas: '#07080f', // app background (dark theme)
}

export const gradient = (id = 'g') =>
  `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">` +
  `<stop offset="0" stop-color="${BRAND.from}"/><stop offset="1" stop-color="${BRAND.to}"/></linearGradient></defs>`

/** Ball seams on a 32x32 grid. */
export const ball = (strokeWidth = 2.2, color = BRAND.seam) =>
  `<g fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">` +
  `<circle cx="16" cy="16" r="9"/>` +
  `<path d="M7 16h18M16 7v18M10.2 9.6c2.6 2.4 2.6 10.4 0 12.8M21.8 9.6c-2.6 2.4-2.6 10.4 0 12.8"/></g>`

/** The rounded-square mark (favicon, "any" icons). */
export const markSvg = () =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${gradient()}` +
  `<rect width="32" height="32" rx="9" fill="url(#g)"/>${ball()}</svg>`

/** Edge-to-edge square for platforms that apply their own mask; `scale` keeps the ball in the safe zone. */
export const fullBleedSvg = (scale) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${gradient()}` +
  `<rect width="32" height="32" fill="url(#g)"/>` +
  `<g transform="translate(16 16) scale(${scale}) translate(-16 -16)">${ball()}</g></svg>`
