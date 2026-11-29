import { describe, expect, it } from 'vitest'
import {
  CANVAS,
  contrast,
  deltaE,
  initials,
  luminance,
  matchupAccents,
  mix,
  parseHex,
  readableOn,
  teamAccent,
} from './colors'

describe('color math', () => {
  it('parses hex with or without #', () => {
    expect(parseHex('#1d428a')).toEqual([29, 66, 138])
    expect(parseHex('F58426')).toEqual([245, 132, 38])
    expect(parseHex('red')).toBeNull()
    expect(parseHex(null)).toBeNull()
  })

  it('computes WCAG luminance and contrast', () => {
    expect(luminance('#000000')).toBe(0)
    expect(luminance('#ffffff')).toBeCloseTo(1)
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21)
    expect(contrast('#777777', '#777777')).toBeCloseTo(1)
  })

  it('mixes colors', () => {
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080')
    expect(mix('#123456', 'bad', 0.5)).toBe('#123456')
  })
})

describe('teamAccent', () => {
  it('keeps a primary color that is already visible', () => {
    expect(teamAccent({ color: '#007a33', altColor: '#ba9653' }, 'dark')).toBe('#007a33')
  })

  it('uses the alternate when the primary is black on dark', () => {
    expect(teamAccent({ color: '#000000', altColor: '#ffffff' }, 'dark')).toBe('#ffffff')
  })

  it('uses the primary when black is fine on light', () => {
    expect(teamAccent({ color: '#000000', altColor: '#ffffff' }, 'light')).toBe('#000000')
  })

  it('lightens a dark saturated primary instead of losing its hue', () => {
    const accent = teamAccent({ color: '#1d428a', altColor: '#f58426' }, 'dark')
    expect(accent).not.toBe('#f58426')
    expect(contrast(accent, CANVAS.dark)).toBeGreaterThanOrEqual(2.2)
    const [r, , b] = parseHex(accent)!
    expect(b).toBeGreaterThan(r) // still blue
  })

  it('falls back to a neutral when colors are missing', () => {
    expect(teamAccent({ color: null, altColor: null }, 'dark')).toBe('#9d9db5')
  })
})

describe('text helpers', () => {
  it('picks readable text', () => {
    expect(readableOn('#fdb927')).toBe('#0b1020')
    expect(readableOn('#552583')).toBe('#ffffff')
  })

  it('builds initials', () => {
    expect(initials('Jalen Brunson')).toBe('JB')
    expect(initials('Giannis Antetokounmpo Jr')).toBe('GA')
    expect(initials('Nene')).toBe('NE')
    expect(initials('  ')).toBe('?')
  })
})

describe('matchupAccents', () => {
  const knicks = { color: '#1d428a', altColor: '#f58426' }
  const pistons = { color: '#1d428a', altColor: '#c8102e' }
  const heat = { color: '#98002e', altColor: '#000000' }

  it('measures perceptual distance', () => {
    expect(deltaE('#1d428a', '#1d428a')).toBe(0)
    expect(deltaE('#000000', '#ffffff')).toBeCloseTo(100, 0)
  })

  it('keeps both primaries when they differ', () => {
    const accents = matchupAccents(heat, knicks, 'light')
    expect(accents).toEqual({ away: teamAccent(heat, 'light'), home: teamAccent(knicks, 'light') })
  })

  it('switches the home team to its alternate when both share a color', () => {
    const accents = matchupAccents(knicks, pistons, 'dark')
    expect(accents.away).toBe(teamAccent(knicks, 'dark'))
    expect(deltaE(accents.away, accents.home)).toBeGreaterThanOrEqual(15)
  })

  it('falls back to neutral when nothing distinct is available', () => {
    const twin = { color: '#1d428a', altColor: '#1d428a' }
    expect(matchupAccents(twin, twin, 'dark').home).toBe('#9d9db5')
  })
})
