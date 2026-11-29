import { describe, expect, it } from 'vitest'
import type { BoxPlayer, PlayerGame, StatLine, TeamGameStats, TeamSeasonStats } from '@/api/types'
import {
  fmtInt,
  fmtMadeAttempted,
  fmtNum,
  fmtPlusMinus,
  gameComparison,
  gameScore,
  groupRoster,
  mean,
  pct,
  pointsTrend,
  rollingAverage,
  seasonComparison,
  topPerformers,
} from './stats'

const EMPTY: StatLine = {
  minutes: null,
  points: null,
  fgm: null,
  fga: null,
  tpm: null,
  tpa: null,
  ftm: null,
  fta: null,
  oreb: null,
  dreb: null,
  reb: null,
  ast: null,
  stl: null,
  blk: null,
  tov: null,
  pf: null,
  plusMinus: null,
}
const line = (s: Partial<StatLine>): StatLine => ({ ...EMPTY, ...s })

// G. Antetokounmpo, MIA @ NY 2026-11-27
const GIANNIS = line({ points: 22, fgm: 10, fga: 19, ftm: 2, fta: 6, oreb: 4, dreb: 19, reb: 23, ast: 3, stl: 0, blk: 0, pf: 4, tov: 2 })

function player(id: string, stats: StatLine | null, extra: Partial<BoxPlayer> = {}): BoxPlayer {
  return {
    id,
    name: `Player ${id}`,
    shortName: `P. ${id}`,
    jersey: null,
    position: null,
    headshot: null,
    starter: false,
    didNotPlay: stats === null,
    reason: null,
    ejected: false,
    stats,
    ...extra,
  }
}

describe('formatting', () => {
  it('computes percentages and guards zero attempts', () => {
    expect(pct(39, 90)).toBeCloseTo(43.33, 2)
    expect(pct(0, 0)).toBeNull()
    expect(pct(null, 10)).toBeNull()
  })

  it('formats numbers with a dash for missing values', () => {
    expect(fmtNum(43.333)).toBe('43.3')
    expect(fmtNum(null)).toBe('–')
    expect(fmtNum(Number.NaN)).toBe('–')
    expect(fmtInt(7.6)).toBe('8')
    expect(fmtMadeAttempted(10, 19)).toBe('10-19')
    expect(fmtMadeAttempted(null, 19)).toBe('–')
    expect(fmtPlusMinus(3)).toBe('+3')
    expect(fmtPlusMinus(-2)).toBe('-2')
    expect(fmtPlusMinus(0)).toBe('0')
  })
})

describe('gameScore', () => {
  it('matches the Hollinger formula on a real line', () => {
    expect(gameScore(GIANNIS)).toBeCloseTo(18.1, 5)
  })

  it('splits total rebounds when offensive/defensive are missing', () => {
    expect(gameScore(line({ reb: 10 }))).toBeCloseTo(3, 5)
  })

  it('is zero for an empty line', () => {
    expect(gameScore(EMPTY)).toBe(0)
  })
})

describe('topPerformers', () => {
  const box = {
    teamId: '1',
    totals: null,
    stats: null,
    season: null,
    players: [
      player('a', line({ points: 30, fga: 30, fgm: 10 })),
      player('b', GIANNIS),
      player('c', line({ points: 4 })),
      player('dnp', null),
    ],
  }

  it('ranks by game score, not raw points, and skips DNPs', () => {
    expect(topPerformers(box, 2).map((p) => p.player.id)).toEqual(['b', 'a'])
    expect(topPerformers(box, 10)).toHaveLength(3)
  })

  it('groups starters, bench and inactive players', () => {
    const groups = groupRoster([
      player('s', GIANNIS, { starter: true }),
      player('b', GIANNIS),
      player('x', null, { starter: true }),
    ])
    expect(groups.starters.map((p) => p.id)).toEqual(['s'])
    expect(groups.bench.map((p) => p.id)).toEqual(['b'])
    expect(groups.inactive.map((p) => p.id)).toEqual(['x'])
  })
})

describe('gameComparison', () => {
  const team = (s: Partial<TeamGameStats>): TeamGameStats => ({
    ...EMPTY,
    pointsInPaint: null,
    fastBreakPoints: null,
    pointsOffTurnovers: null,
    largestLead: null,
    ...s,
  })
  const rows = gameComparison(
    team({ fgm: 39, fga: 90, tpm: 11, tpa: 45, reb: 43, ast: 26, tov: 10 }),
    team({ fgm: 37, fga: 79, tpm: 8, tpa: 32, reb: 42, ast: 29, tov: 17 }),
  )
  const byKey = Object.fromEntries(rows.map((r) => [r.key, r]))

  it('has the five broadcast stats in order', () => {
    expect(rows.map((r) => r.label)).toEqual(['FG%', '3P%', 'REB', 'AST', 'TOV'])
  })

  it('computes percentages from makes and attempts', () => {
    expect(byKey.fg!.awayText).toBe('43.3')
    expect(byKey.fg!.homeText).toBe('46.8')
    expect(byKey.fg!.leader).toBe('home')
  })

  it('treats fewer turnovers as better', () => {
    expect(byKey.tov!.leader).toBe('away')
    expect(byKey.tov!.awayShare).toBeCloseTo(10 / 27, 5)
  })

  it('handles missing values and ties', () => {
    const [fg, , reb] = gameComparison(team({ reb: 5 }), team({ reb: 5 }))
    expect(fg!.awayShare).toBe(0.5)
    expect(fg!.leader).toBeNull()
    expect(fg!.awayText).toBe('–')
    expect(reb!.leader).toBeNull()
  })
})

describe('seasonComparison', () => {
  const season = (s: Partial<TeamSeasonStats>): TeamSeasonStats => ({
    points: null,
    pointsAgainst: null,
    fgPct: null,
    tpPct: null,
    rebounds: null,
    assists: null,
    steals: null,
    blocks: null,
    turnovers: null,
    streak: null,
    lastTen: null,
    ...s,
  })

  it('compares per-game averages', () => {
    const rows = seasonComparison(season({ points: 107.4, turnovers: 16 }), season({ points: 110.6, turnovers: 14.7 }))
    expect(rows[0]).toMatchObject({ label: 'PPG', awayText: '107.4', homeText: '110.6', leader: 'home' })
    expect(rows.at(-1)).toMatchObject({ label: 'TOV', leader: 'home' })
  })
})

describe('player trends', () => {
  it('computes a trailing average once the window is full', () => {
    expect(rollingAverage([10, 20, 30, 40], 3)).toEqual([null, null, 20, 30])
    expect(rollingAverage([], 3)).toEqual([])
  })

  it('builds a chronological points series from newest-first games', () => {
    const game = (id: string, points: number | null, date: string): PlayerGame => ({
      id,
      date,
      opponent: null,
      home: true,
      result: 'W',
      teamScore: null,
      opponentScore: null,
      seasonType: 'regular',
      note: null,
      stats: line({ points }),
    })
    const trend = pointsTrend(
      [game('3', 30, '2026-11-03'), game('2', null, '2026-11-02'), game('1', 20, '2026-11-01')],
      2,
    )
    expect(trend.map((p) => p.id)).toEqual(['1', '3'])
    expect(trend.map((p) => p.rolling)).toEqual([null, 25])
    expect(trend[0]!.opponent).toBe('?')
  })

  it('averages', () => {
    expect(mean([1, 2, 3])).toBe(2)
    expect(mean([])).toBeNull()
  })
})
