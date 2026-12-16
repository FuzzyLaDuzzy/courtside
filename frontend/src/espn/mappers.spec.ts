// The cases of backend/tests/test_mappers.py: the app's copy must read ESPN exactly as the server does.
import { describe, expect, it } from 'vitest'
import type { GameStatus } from '@/api/types'
import { espnFixture } from '@/test/espn'
import { mapCalendar, mapCompetitor, mapEvent, mapScoreboard, mapStatus, mapTeam, pickLogo, positionAbbr, sizedImage } from './mappers'

describe('recorded scoreboards', () => {
  it('maps scores, winners and records of a final scoreboard', () => {
    const board = mapScoreboard(espnFixture('scoreboard_final'), '20261127')
    expect(board.date).toBe('20261127')
    expect(board.games).toHaveLength(4)

    const game = board.games.find((g) => g.id === '401909326')!
    expect(game.status.state).toBe('post')
    expect(game.status.completed).toBe(true)
    expect(game.status.clock).toBeNull()
    expect([game.away.team.abbreviation, game.away.score, game.away.winner]).toEqual(['MIA', 108, true])
    expect([game.home.team.abbreviation, game.home.score, game.home.winner]).toEqual(['NY', 105, false])
    expect(game.home.linescores).toEqual([21, 23, 35, 26])
    expect(game.home.linescores.reduce((a, b) => a + b)).toBe(game.home.score)
    expect(game.home.record).toBe('12-7')
    expect(game.home.team.color).toBe('#1d428a')
    expect(game.home.team.logo).toBe('https://a.espncdn.com/combiner/i?img=/i/teamlogos/nba/500/scoreboard/ny.png&w=128&h=128')
    expect(game.venue).toBe('Madison Square Garden')
  })

  it("includes each team's points leader", () => {
    const board = mapScoreboard(espnFixture('scoreboard_final'), '20261127')
    const leader = board.games.find((g) => g.id === '401909326')!.home.leader!
    expect([leader.name, leader.value, leader.stat]).toEqual(['Jalen Brunson', '27', 'PTS'])
    expect(leader.headshot).toBe('https://a.espncdn.com/combiner/i?img=/i/headshots/nba/players/full/3934672.png&w=160&h=116')
  })

  it('sorts games by tip-off', () => {
    const dates = mapScoreboard(espnFixture('scoreboard_final'), '20261127').games.map((g) => g.date!)
    expect(dates).toEqual([...dates].sort())
  })

  it('gives a game that has not started no score and keeps its tip-off', () => {
    const game = mapScoreboard(espnFixture('scoreboard_pre'), '20261128').games[0]!
    expect(game.status.state).toBe('pre')
    expect(game.home.score).toBeNull()
    expect(game.away.score).toBeNull()
    expect(game.home.winner).toBeNull()
    expect(game.home.linescores).toEqual([])
    expect(game.date).toBe('2026-11-28T22:00:00Z')
    expect(game.broadcast).toBeTruthy() // local market networks when no national broadcast
    expect(game.home.leader?.stat).toBe('PPG')
  })

  it('reads live and halftime games', () => {
    const [live, half] = mapScoreboard(espnFixture('scoreboard_live'), '20261127').games
    expect([live!.status.state, live!.status.period, live!.status.clock]).toEqual(['in', 3, '5:42'])
    expect(live!.status.phase).toBeNull()
    expect(live!.home.winner).toBeNull()
    expect(live!.home.linescores).toHaveLength(3)
    expect(half!.status.state).toBe('in')
    expect(half!.status.phase).toBe('halftime')
  })

  it('lists game days compact and sorted', () => {
    const { dates } = mapCalendar(espnFixture('scoreboard_final'))
    expect(dates[0]).toBe('20261003')
    expect(dates.every((d) => /^\d{8}$/.test(d))).toBe(true)
    expect(dates).toEqual([...new Set(dates)].sort())
  })
})

describe('defensive parsing', () => {
  const event = () => espnFixture('scoreboard_final').events[0]

  it('survives garbage', () => {
    expect(mapScoreboard({}, '20261127').games).toEqual([])
    expect(mapScoreboard({ events: 'nope' }, '20261127').games).toEqual([])
    expect(mapScoreboard({ events: [null, 3, 'x', {}] }, '20261127').games).toEqual([])
    expect(mapScoreboard(null, '20261127').games).toEqual([])
  })

  it('skips an event without competitors', () => {
    const raw = event()
    raw.competitions[0].competitors = []
    expect(mapEvent(raw)).toBeNull()
  })

  it('skips an event whose team has no id', () => {
    const raw = event()
    delete raw.competitions[0].competitors[0].team.id
    expect(mapEvent(raw)).toBeNull()
  })

  it('turns missing optional fields into null', () => {
    const raw = event()
    const comp = raw.competitions[0]
    for (const competitor of comp.competitors) {
      for (const key of ['records', 'linescores', 'leaders', 'winner']) delete competitor[key]
      delete competitor.team.logo
      competitor.team.color = 'not-a-color'
    }
    delete comp.venue
    delete comp.broadcasts
    delete raw.date
    delete comp.date

    const game = mapEvent(raw)!
    expect(game.home.record).toBeNull()
    expect(game.home.linescores).toEqual([])
    expect(game.home.leader).toBeNull()
    expect(game.home.winner).toBeNull()
    expect(game.home.team.color).toBeNull()
    expect(game.home.team.logo).toBeNull()
    expect(game.venue).toBeNull()
    expect(game.date).toBeNull()
  })

  it('falls back to list order when competitors have no home/away', () => {
    const raw = event()
    for (const competitor of raw.competitions[0].competitors) delete competitor.homeAway
    expect(mapEvent(raw)!.home.team.abbreviation).toBe('NY')
  })

  it('reads a score given as a value object', () => {
    const post: GameStatus = { state: 'post', phase: null, period: 0, clock: null, detail: null, completed: false }
    const team = mapCompetitor({ team: { id: '1', abbreviation: 'ATL' }, score: { value: 112.0, displayValue: '112' } }, 'home', post)
    expect(team?.score).toBe(112)
  })

  it('treats an unknown status as not started', () => {
    expect(mapStatus(null).state).toBe('pre')
    expect(mapStatus({ type: { state: 'weird' } }).state).toBe('pre')
    expect(mapStatus({ type: { name: 'STATUS_POSTPONED', state: 'post' } }).state).toBe('postponed')
  })

  it("falls back to the team's logos list", () => {
    const team = mapTeam({
      id: '18',
      abbreviation: 'NY',
      logos: [
        { href: 'https://x/dark.png', rel: ['full', 'dark'] },
        { href: 'https://x/default.png', rel: ['full', 'default'] },
      ],
    })!
    expect(team.logo).toBe('https://x/default.png')
    expect(team.logoDark).toBe('https://x/dark.png')
    expect(team.displayName).toBe('NY')
  })

  it('skips logos without an address', () => {
    expect(pickLogo([{ rel: ['full'] }, null])).toBeNull()
    expect(pickLogo('nope')).toBeNull()
  })

  it('resizes only ESPN CDN images', () => {
    expect(sizedImage('https://a.espncdn.com/i/teamlogos/nba/500/ny.png', 64)).toBe(
      'https://a.espncdn.com/combiner/i?img=/i/teamlogos/nba/500/ny.png&w=64&h=64',
    )
    expect(sizedImage('https://example.com/i/logo.png', 64)).toBe('https://example.com/i/logo.png')
    expect(sizedImage('https://a.espncdn.com/combiner/i?img=/i/x.png&w=1', 64)).toMatch(/w=1$/)
    expect(sizedImage(null, 64)).toBeNull()
  })

  it('lists a dateless game last and skips a malformed event', () => {
    const at = (date?: string) => {
      const raw = event()
      if (date) raw.date = date
      else delete raw.date
      delete raw.competitions[0].date
      return raw
    }
    const board = mapScoreboard({ events: [at(), 'junk', at('2026-11-28T00:30Z'), at('2026-11-28T00:00Z')] }, '20261127')
    expect(board.games.map((g) => g.date)).toEqual(['2026-11-28T00:00:00Z', '2026-11-28T00:30:00Z', null])
  })
})

it('reads a position, and nothing for the placeholders', () => {
  expect(positionAbbr({ abbreviation: 'PG' })).toBe('PG')
  expect(positionAbbr('NA')).toBeNull()
  expect(positionAbbr({ abbreviation: '--' })).toBeNull()
  expect(positionAbbr(null)).toBeNull()
})
