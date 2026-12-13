// The cases of backend/tests/test_boxscore.py, and those of test_plays.py, test_injuries_series.py,
// test_shots.py and test_flow.py that need a whole game.
import { describe, expect, it } from 'vitest'
import { espnFixture } from '@/test/espn'
import { mapGameDetail } from './boxscore'
import { mapPlays } from './plays'

const final = () => mapGameDetail(espnFixture('summary_final'))!

describe('a final game', () => {
  it('has its header', () => {
    const detail = final()
    const game = detail.game
    expect([game.away.team.abbreviation, game.away.score]).toEqual(['MIA', 108])
    expect([game.home.team.abbreviation, game.home.score]).toEqual(['NY', 105])
    expect(game.status.state).toBe('post')
    expect(game.status.period).toBe(4) // derived from the line score; the header omits it
    expect(game.away.linescores).toEqual([31, 29, 26, 22])
    expect(game.venue).toBe('Madison Square Garden')
    expect(detail.attendance).toBe(19812)
  })

  it('orders the teams away, then home', () => {
    const detail = final()
    expect(detail.teams.map((t) => t.teamId)).toEqual([detail.game.away.team.id, detail.game.home.team.id])
  })

  it('maps player rows by key', () => {
    const giannis = final().teams[0]!.players.find((p) => p.shortName === 'G. Antetokounmpo')!
    expect(giannis.starter).toBe(true)
    expect(giannis.didNotPlay).toBe(false)
    expect(giannis.reason).toBeNull() // ESPN sends a reason for everyone; ignored for players who played
    expect(giannis.position).toBe('F')
    expect(giannis.headshot).toContain('w=160')
    const s = giannis.stats!
    expect([s.minutes, s.points, s.fgm, s.fga, s.tpm, s.tpa, s.ftm, s.fta]).toEqual([32, 22, 10, 19, 0, 4, 2, 6])
    expect([s.oreb, s.dreb, s.reb, s.ast, s.stl, s.blk, s.tov, s.pf, s.plusMinus]).toEqual([4, 19, 23, 3, 0, 0, 2, 4, 3])
  })

  it('keeps the reason and no stats for players who did not play', () => {
    const dnp = final().teams[0]!.players.find((p) => p.didNotPlay)!
    expect(dnp.stats).toBeNull()
    expect(dnp.reason).toBe("COACH'S DECISION")
  })

  it('has team totals and game stats', () => {
    const away = final().teams[0]!
    expect(away.totals!.points).toBe(108)
    const stats = away.stats!
    expect([stats.fgm, stats.fga, stats.tpm, stats.tpa]).toEqual([39, 90, 11, 45])
    expect([stats.reb, stats.ast]).toEqual([43, 26])
    expect(stats.tov).toBe(10) // total turnovers (players + team)
    expect(stats.pointsInPaint).toBe(46)
    expect(away.season).toBeNull()
  })

  it('has the leaders', () => {
    const top = final().leaders[1]!.leaders[0]!
    expect([top.stat, top.shortName, top.value]).toEqual(['PTS', 'J. Brunson', '27'])
  })

  it('takes an overtime final period from the line score', () => {
    const raw = espnFixture('summary_final')
    for (const competitor of raw.header.competitions[0].competitors) competitor.linescores.push({ displayValue: '10' })
    expect(mapGameDetail(raw)!.game.status.period).toBe(5)
  })

  it('has every play with text, in game order', () => {
    const summary = espnFixture('summary_final')
    const plays = mapPlays(summary)
    expect(plays).toHaveLength(226)
    expect(plays.filter((p) => p.scoring)).toHaveLength(118)
    expect(plays.at(-1)!.text).toBe('Jalen Brunson misses 25-foot three point pullup jump shot')
    const lastBasket = plays.filter((p) => p.scoring).at(-1)!
    expect([lastBasket.period, lastBasket.clock, lastBasket.teamId]).toEqual([4, '7.2', '14'])
    expect(lastBasket.text).toBe('Pelle Larsson makes dunk (Davion Mitchell assists)')
    expect([lastBasket.awayScore, lastBasket.homeScore]).toEqual([108, 105])
    expect(mapGameDetail(summary)!.plays).toHaveLength(226)
  })

  it('has the injury report, away team first', () => {
    const detail = final()
    expect(detail.injuries!.map((t) => t.teamId)).toEqual(['14', '18']) // away (MIA) first
    expect(detail.injuries![1]!.players.map((p) => [p.name, p.injury])).toContainEqual(['M. McBride', 'Out (Groin)'])
  })

  it('has the season series', () => {
    const series = final().series![0]!
    expect(series.summary).toBe('MIA leads series 1-0')
    expect(series.games).toHaveLength(3)
    const [first, upcoming] = series.games as [(typeof series.games)[0], (typeof series.games)[0]]
    expect([first.id, first.state, first.status]).toEqual(['401909326', 'post', 'Final'])
    expect([first.awayId, first.awayScore, first.homeId, first.homeScore]).toEqual(['14', 108, '18', 105])
    expect(first.winnerId).toBe('14')
    expect(upcoming.state).toBe('pre')
    expect([upcoming.awayScore, upcoming.homeScore, upcoming.winnerId]).toEqual([null, null, null])
  })

  it('charts every field goal attempt', () => {
    const detail = final()
    for (const box of detail.teams) {
      const mine = detail.shots!.filter((s) => s.teamId === box.teamId)
      expect([mine.filter((s) => s.made).length, mine.length]).toEqual([box.totals!.fgm, box.totals!.fga])
    }
  })

  it('rates a close final high, with its reasons', () => {
    const detail = final()
    expect(detail.rating!.final).toBe(true)
    expect(detail.rating!.score).toBeGreaterThanOrEqual(8.5)
    expect(detail.rating!.score).toBeLessThanOrEqual(10)
    expect(detail.rating!.label).toBe('Instant classic')
    expect(detail.rating!.tags).toContain('Down to the wire')
    expect(detail.runs!.length).toBeGreaterThan(0)
    expect(detail.runs!.length).toBeLessThanOrEqual(4)
  })
})

it('reads a live game whose minutes are not set yet', () => {
  const detail = mapGameDetail(espnFixture('summary_live'))!
  expect(detail.game.status.state).toBe('in')
  expect(detail.game.status.clock).toBe('11:03')
  const player = detail.teams[0]!.players.find((p) => !p.didNotPlay)!
  expect(player.stats!.minutes).toBeNull() // ESPN sends "--" early in a game
  expect(player.stats!.points).toBe(0)
})

it('has season stats and per-game leaders before tip-off', () => {
  const detail = mapGameDetail(espnFixture('summary_pre'))!
  expect(detail.game.status.state).toBe('pre')
  const away = detail.teams[0]!
  expect(away.players).toEqual([])
  expect(away.stats).toBeNull()
  const season = away.season!
  expect([season.points, season.fgPct, season.streak, season.lastTen]).toEqual([107.4, 45.0, 'L2', '5-5'])
  expect(new Set(detail.leaders[0]!.leaders.map((l) => l.stat))).toEqual(new Set(['PPG', 'RPG', 'APG']))
})

it('rejects a garbage summary, or degrades', () => {
  expect(mapGameDetail({})).toBeNull()
  expect(mapGameDetail(null)).toBeNull()
  const raw = espnFixture('summary_final')
  raw.boxscore = { players: [null, { team: {} }, { team: { id: '14' }, statistics: 'x' }] }
  raw.leaders = 'nope'
  delete raw.gameInfo
  const detail = mapGameDetail(raw)!
  expect(detail.attendance).toBeNull()
  expect(detail.leaders).toEqual([])
  expect(detail.teams[0]!.players).toEqual([])
})
