import { describe, expect, it } from 'vitest'
import { backStep } from './back'

describe('backStep (Android back rules)', () => {
  it('leaves the app from Scores, after first returning to today', () => {
    expect(backStep({ path: '/', hasQuery: false, tab: 'home' }, true)).toEqual({ kind: 'exit' })
    expect(backStep({ path: '/', hasQuery: true, tab: 'home' }, true)).toEqual({ kind: 'navigate', to: '/' })
  })

  it('goes from the first screen of any other tab to Scores', () => {
    for (const [path, tab] of [
      ['/standings', 'standings'],
      ['/teams', 'teams'],
      ['/search', 'search'],
      ['/matchup', 'matchup'],
    ] as const) {
      expect(backStep({ path, hasQuery: false, tab }, true)).toEqual({ kind: 'navigate', to: '/' })
    }
  })

  it('goes back a page from deeper screens', () => {
    expect(backStep({ path: '/players/3112335', hasQuery: false, tab: 'players' }, true)).toEqual({ kind: 'history' })
    expect(backStep({ path: '/standings/odds', hasQuery: false, tab: 'standings' }, true)).toEqual({ kind: 'history' })
  })

  it("goes to the tab's first screen when the app was opened right there", () => {
    expect(backStep({ path: '/teams/18', hasQuery: false, tab: 'teams' }, false)).toEqual({ kind: 'navigate', to: '/teams' })
    expect(backStep({ path: '/game/401', hasQuery: false, tab: 'home' }, false)).toEqual({ kind: 'navigate', to: '/' })
    expect(backStep({ path: '/standings/lottery', hasQuery: false, tab: 'standings' }, false)).toEqual({
      kind: 'navigate',
      to: '/standings',
    })
    expect(backStep({ path: '/nowhere', hasQuery: false }, false)).toEqual({ kind: 'navigate', to: '/' })
  })
})
