import { describe, expect, it } from 'vitest'
import type { Matchup, MatchupTeam, SimPlayer, TeamRates } from '@/api/types'
import { formatClock, playGame, prepareGame, simulateMany } from './game'
import { mulberry32 } from './random'

const LEAGUE: TeamRates = {
  games: 20,
  points: 113,
  fgm: 40.5,
  fga: 88,
  tpm: 13.5,
  tpa: 38,
  ftm: 18.5,
  fta: 24,
  oreb: 12,
  dreb: 32,
  ast: 26.5,
  tov: 14.4,
  stl: 8.2,
  blk: 4.9,
}

function player(id: string, scale: number, injury: string | null = null, shooting = 1): SimPlayer {
  return {
    id,
    name: `Player ${id}`,
    shortName: `P. ${id}`,
    position: 'G',
    headshot: null,
    games: 20,
    minutes: 30 * scale,
    points: 14 * scale,
    fgm: 5.1 * scale * shooting,
    fga: 11 * scale,
    tpm: 1.7 * scale * shooting,
    tpa: 4.8 * scale,
    ftm: 2.3 * scale,
    fta: 3 * scale,
    reb: 5.4 * scale,
    ast: 3.3 * scale,
    stl: 1 * scale,
    blk: 0.6 * scale,
    tov: 1.8 * scale,
    injury,
  }
}

function team(id: string, shooting = 1, players?: SimPlayer[]): MatchupTeam {
  const offense = { ...LEAGUE, fgm: LEAGUE.fgm * shooting, tpm: LEAGUE.tpm * shooting, points: LEAGUE.points * shooting }
  return {
    team: { id, abbreviation: id, name: id, displayName: id, location: null, color: null, altColor: null, logo: null, logoDark: null },
    record: '10-10',
    offense,
    defense: { ...LEAGUE },
    players: players ?? Array.from({ length: 9 }, (_, i) => player(`${id}${i}`, i < 5 ? 1.1 : 0.7, null, shooting)),
  }
}

const matchup = (home: MatchupTeam, away: MatchupTeam, homeCourt = 2.5): Matchup => ({ home, away, league: LEAGUE, homeCourt })

describe('game simulation', () => {
  it('plays a complete, self-consistent game', () => {
    const result = playGame(prepareGame(matchup(team('H'), team('A'))), mulberry32(5), { log: true })
    expect(result.home).not.toBe(result.away)
    expect(result.periods).toBeGreaterThanOrEqual(4)
    for (const side of ['home', 'away'] as const) {
      const score = result[side]
      expect(result.box[side].reduce((total, line) => total + line.pts, 0)).toBe(score)
      expect(result.quarters[side].reduce((a, b) => a + b, 0)).toBe(score)
      expect(result.quarters[side]).toHaveLength(result.periods)
      for (const line of result.box[side]) {
        expect(line.pts).toBe(2 * (line.fgm - line.tpm) + 3 * line.tpm + line.ftm)
        expect(line.fgm).toBeLessThanOrEqual(line.fga)
      }
      const minutes = result.box[side].reduce((total, line) => total + line.min, 0)
      expect(Math.abs(minutes - (240 + 25 * (result.periods - 4)))).toBeLessThanOrEqual(5)
    }
    const last = result.plays.at(-1)!
    expect([last.homeScore, last.awayScore]).toEqual([result.home, result.away])
    expect(result.plays.every((play, i) => i === 0 || play.elapsed >= result.plays[i - 1]!.elapsed)).toBe(true)
  })

  it('is repeatable with the same seed', () => {
    const game = prepareGame(matchup(team('H'), team('A')))
    expect(playGame(game, mulberry32(9), { log: true })).toEqual(playGame(game, mulberry32(9), { log: true }))
  })

  it('scores like an NBA game and rewards better shooting', () => {
    const even = simulateMany(prepareGame(matchup(team('H'), team('A'))), 400, 11)
    expect(even.avgHome).toBeGreaterThan(100)
    expect(even.avgHome).toBeLessThan(126)
    expect(even.avgAway).toBeGreaterThan(100)
    expect(even.homeWins / even.games).toBeGreaterThan(0.5) // home court
    expect(even.homeWins / even.games).toBeLessThan(0.7)
    expect(even.margins).toHaveLength(400)

    const lopsided = simulateMany(prepareGame(matchup(team('H'), team('A', 1.12))), 400, 11)
    expect(lopsided.homeWins / lopsided.games).toBeLessThan(0.35)
    expect(lopsided.leaders.away[0]!.pts).toBeGreaterThan(lopsided.leaders.away.at(-1)!.pts)
  })

  it('leaves injured players out unless asked', () => {
    const players = [player('X', 1.4, 'Out'), ...Array.from({ length: 8 }, (_, i) => player(String(i), 1))]
    const prepared = prepareGame(matchup(team('H', 1, players), team('A')))
    expect(prepared.home.players.some((p) => p.id === 'X')).toBe(false)
    expect(prepareGame(matchup(team('H', 1, players), team('A')), { includeInjured: true }).home.players[0]!.id).toBe('X')
  })

  it('works for a team without player stats', () => {
    const result = playGame(prepareGame(matchup(team('H', 1, []), team('A'))), mulberry32(2))
    expect(result.box.home).toHaveLength(1)
    expect(result.box.home[0]!.pts).toBe(result.home)
  })

  it('formats the game clock', () => {
    expect(formatClock(720)).toBe('12:00')
    expect(formatClock(65.2)).toBe('1:06')
    expect(formatClock(0)).toBe('0:00')
  })
})
