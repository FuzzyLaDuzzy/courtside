import { describe, expect, it } from 'vitest'
import type { SeasonOutcome, SeasonSimInput, SimTeam, TeamRef } from '@/api/types'
import type { SeasonOdds, TeamOdds } from '@/sim/season'
import { brier, calibrationVerdict, checkpointRows, resultOf, summarize } from './backtest'

const ref = (id: string): TeamRef => ({
  id,
  abbreviation: id,
  name: id,
  displayName: id,
  location: null,
  color: null,
  altColor: null,
  logo: null,
  logoDark: null,
})
const outcome: SeasonOutcome = { wins: {}, losses: {}, playoffs: ['A', 'B', 'C'], finalists: ['A', 'B'], champion: 'A' }

describe('backtest helpers', () => {
  it('names what happened to each team', () => {
    expect(['A', 'B', 'C', 'D'].map((t) => resultOf(t, outcome))).toEqual(['champion', 'finals', 'playoffs', 'missed'])
  })

  it('scores probability forecasts', () => {
    expect(brier([1, 0], [true, false])).toBe(0)
    expect(brier([0.5, 0.5], [true, false])).toBe(0.25)
    expect(brier([0.9], [false])).toBeCloseTo(0.81)
  })

  it('builds checkpoint rows and compares them with the standings that day', () => {
    // Ten teams in one conference: the top 8 by record are the "baseline" playoff teams.
    const teams: SimTeam[] = Array.from({ length: 10 }, (_, i) => ({
      team: ref(String.fromCharCode(65 + i)),
      conference: 'East',
      wins: 20 - i,
      losses: i,
      rating: 0,
      uncertainty: 1,
      gamesLeft: 0,
    }))
    const input = { teams, remaining: [], homeCourt: 2, gameSd: 12, season: null, updated: '' } as SeasonSimInput
    const odds: SeasonOdds = {
      sims: 1,
      teams: teams.map((t, i) => ({ id: t.team.id, playoffs: i < 3 ? 0.9 : i === 9 ? 0.6 : 0.1, title: i === 0 ? 0.5 : 0 }) as TeamOdds),
    }
    const rows = checkpointRows(input, odds, outcome)
    expect(rows[0]!.team.id).toBe('A') // most likely first
    expect(rows.find((r) => r.team.id === 'J')!.inTopEight).toBe(false)
    const summary = summarize(rows)
    expect(summary.confident).toEqual({ made: 3, total: 3 })
    expect(summary.longShots).toEqual({ made: 0, total: 6 })
    expect(summary.brier).toBeLessThan(summary.baselineBrier) // the baseline wrongly says 5 more teams make it
  })

  it('describes calibration in plain words', () => {
    expect(calibrationVerdict([{ low: 0.7, high: 0.75, predicted: 0.72, actual: 0.78, games: 100 }]).text).toMatch(/cautious/)
    expect(calibrationVerdict([{ low: 0.7, high: 0.75, predicted: 0.72, actual: 0.65, games: 100 }]).text).toMatch(/overconfident/)
    expect(calibrationVerdict([{ low: 0.7, high: 0.75, predicted: 0.72, actual: 0.73, games: 100 }]).text).toMatch(/well calibrated/)
  })
})
