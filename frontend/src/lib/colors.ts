import type { TeamRef } from '@/api/types'

export type Theme = 'dark' | 'light'

/** Page background per theme; keep in sync with --c-canvas in main.css. */
export const CANVAS: Record<Theme, string> = { dark: '#07090e', light: '#eef1f6' }
const NEUTRAL: Record<Theme, string> = { dark: '#9aa3b5', light: '#545f73' }

const HEX_RE = /^#?([0-9a-f]{6})$/i

export function parseHex(hex: string | null | undefined): [number, number, number] | null {
  const match = hex ? HEX_RE.exec(hex.trim()) : null
  if (!match) return null
  const value = Number.parseInt(match[1]!, 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

function toHex([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`
}

/** WCAG relative luminance (0 black .. 1 white). */
export function luminance(hex: string): number {
  const rgb = parseHex(hex)
  if (!rgb) return 0
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

/** Blend a toward b by t (0..1). */
export function mix(a: string, b: string, t: number): string {
  const x = parseHex(a)
  const y = parseHex(b)
  if (!x || !y) return a
  return toHex([0, 1, 2].map((i) => x[i]! + (y[i]! - x[i]!) * t) as [number, number, number])
}

function saturation(hex: string): number {
  const rgb = parseHex(hex)
  if (!rgb) return 0
  const max = Math.max(...rgb) / 255
  const min = Math.min(...rgb) / 255
  return max === 0 ? 0 : (max - min) / max
}

const MIN_CONTRAST = 2.2

/**
 * A team color that stays visible on the current background. Keeps the
 * primary hue when possible (lightening/darkening it), falls back to the
 * alternate color for black/white primaries.
 */
export function teamAccent(team: Pick<TeamRef, 'color' | 'altColor'>, theme: Theme): string {
  const bg = CANVAS[theme]
  const primary = parseHex(team.color) ? team.color! : null
  const alt = parseHex(team.altColor) ? team.altColor! : null

  if (primary && contrast(primary, bg) >= MIN_CONTRAST) return primary
  if (primary && saturation(primary) < 0.15 && alt && contrast(alt, bg) >= MIN_CONTRAST) return alt
  if (primary) {
    const toward = theme === 'dark' ? '#ffffff' : '#000000'
    for (let t = 0.15; t < 1; t += 0.15) {
      const candidate = mix(primary, toward, t)
      if (contrast(candidate, bg) >= MIN_CONTRAST + 0.3) return candidate
    }
  }
  if (alt && contrast(alt, bg) >= MIN_CONTRAST) return alt
  return NEUTRAL[theme]
}

/** OKLab (L, a, b) of a hex color; used for perceptual color distance. */
export function oklab(hex: string): [number, number, number] {
  const rgb = parseHex(hex) ?? [0, 0, 0]
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  const l = Math.cbrt(0.4122214708 * r + 0.5363069807 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995457 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675778 * s,
  ]
}

/** Perceptual distance (OKLab Delta E x100). Under ~15, two colors read as the same. */
export function deltaE(a: string, b: string): number {
  const [l1, a1, b1] = oklab(a)
  const [l2, a2, b2] = oklab(b)
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2) * 100
}

const DISTINCT_DELTA_E = 15

/**
 * Accents for two teams shown side by side. When both teams share a color
 * (e.g. two navy primaries) the home team switches to its alternate color,
 * and to a neutral if that is still too close.
 */
export function matchupAccents(
  away: Pick<TeamRef, 'color' | 'altColor'>,
  home: Pick<TeamRef, 'color' | 'altColor'>,
  theme: Theme,
): { away: string; home: string } {
  const awayAccent = teamAccent(away, theme)
  let homeAccent = teamAccent(home, theme)
  if (deltaE(awayAccent, homeAccent) < DISTINCT_DELTA_E) {
    homeAccent = teamAccent({ color: home.altColor, altColor: home.color }, theme)
  }
  if (deltaE(awayAccent, homeAccent) < DISTINCT_DELTA_E) homeAccent = NEUTRAL[theme]
  return { away: awayAccent, home: homeAccent }
}

/** Black or white text, whichever reads better on bg. */
export function readableOn(bg: string): string {
  return contrast(bg, '#ffffff') >= contrast(bg, '#0b1020') ? '#ffffff' : '#0b1020'
}

export function initials(name: string, max = 2): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  if (words.length === 1) return words[0]!.slice(0, max).toUpperCase()
  return words
    .slice(0, max)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
}
