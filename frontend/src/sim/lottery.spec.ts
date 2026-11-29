import { describe, expect, it } from 'vitest'
import type { Standings, StandingsEntry, TeamRef } from '@/api/types'
import { drawLottery, lotteryTeams, pickOdds } from './lottery'
import { mulberry32 } from './random'

const ref = (id: string): TeamRef => ({
  id,
  abbreviation: `T${id.padStart(2, '0')}`,
  name: id,
  displayName: id,
  location: null,
  color: null,
  altColor: null,
  logo: null,
  logoDark: null,
})

function entry(id: number, seed: number, wins: number): StandingsEntry {
  return {
    team: ref(String(id)),
    seed,
    wins,
    losses: 82 - wins,
    winPct: wins / 82,
    gamesBehind: null,
    streak: null,
    home: null,
    road: null,
    lastTen: null,
    pointsFor: null,
    pointsAgainst: null,
    differential: null,
    clincher: null,
  }
}

/** Each conference: seed s has 60 - 2s wins (East) or 61 - 2s (West), so every record differs. */
function standings(tie = false): Standings {
  const conference = (offset: number, name: string, base: number) => ({
    id: name,
    name,
    shortName: name,
    entries: Array.from({ length: 15 }, (_, i) => entry(offset + i + 1, i + 1, base - 2 * (i + 1))),
  })
  const result = { season: '2026-27', conferences: [conference(0, 'East', 60), conference(15, 'West', 61)] }
  if (tie) result.conferences[1]!.entries[14]!.wins = 30 // the two worst teams finish level
  if (tie) result.conferences[1]!.entries[14]!.losses = 52
  return result
}

describe('draft lottery', () => {
  it('takes seeds 9-15 from each conference, worst record first', () => {
    const teams = lotteryTeams(standings())
    expect(teams).toHaveLength(14)
    expect(teams.map((t) => t.chances)).toEqual([140, 140, 140, 125, 105, 90, 75, 60, 45, 30, 20, 15, 10, 5])
    expect(teams[0]!.wins).toBe(30)
    for (let i = 1; i < teams.length; i++) expect(teams[i]!.wins).toBeGreaterThanOrEqual(teams[i - 1]!.wins)
  })

  it('splits the chances of tied teams', () => {
    const teams = lotteryTeams(standings(true))
    expect(teams[0]!.wins).toBe(teams[1]!.wins)
    expect(teams[0]!.chances).toBe(140)
    const tiedAtFourth = lotteryTeams({
      season: null,
      conferences: [
        { id: 'a', name: 'a', shortName: 'a', entries: [...Array.from({ length: 8 }, (_, i) => entry(100 + i, i + 1, 60)), entry(1, 9, 20), entry(2, 10, 21), entry(3, 11, 22), entry(4, 12, 23), entry(5, 13, 23)] },
      ],
    })
    expect(tiedAtFourth.slice(3, 5).map((t) => t.chances)).toEqual([115, 115])
  })

  it('matches the official odds for the worst team', () => {
    const odds = pickOdds(lotteryTeams(standings()))
    const worst = odds[0]!
    expect(worst[0]).toBeCloseTo(0.14, 6)
    expect(worst[1]).toBeCloseTo(0.134, 3)
    expect(worst[2]).toBeCloseTo(0.127, 3)
    expect(worst[3]).toBeCloseTo(0.12, 3)
    expect(worst[4]).toBeCloseTo(0.479, 3)
    expect(worst.slice(5).every((p) => p === 0)).toBe(true) // can fall at most four spots
    for (const row of odds) expect(row.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9)
    for (let pick = 0; pick < odds.length; pick++) {
      expect(odds.reduce((total, row) => total + row[pick]!, 0)).toBeCloseTo(1, 9)
    }
  })

  it('draws four winners, then everyone else in order', () => {
    const teams = lotteryTeams(standings())
    const order = drawLottery(teams, mulberry32(42))
    expect(new Set(order.map((t) => t.team.id)).size).toBe(14)
    const rest = order.slice(4).map((t) => t.slot)
    expect(rest).toEqual([...rest].sort((a, b) => a - b))
  })
})
