import { describe, expect, it } from 'vitest'
import type { Play } from '@/api/types'
import { latestPeriod, playsToShow } from './plays'

const play = (id: string, period: number, scoring = false): Play => ({
  id,
  period,
  clock: '5:00',
  teamId: '18',
  text: `play ${id}`,
  scoring,
  awayScore: 0,
  homeScore: 0,
})

const game = [play('a', 1), play('b', 1, true), play('c', 2), play('d', 2, true), play('e', 2)]
const ids = (plays: Play[]) => plays.map((p) => p.id)

describe('play-by-play', () => {
  it('opens on the latest quarter', () => {
    expect(latestPeriod([])).toBe(1)
    expect(latestPeriod([play('a', 1), play('b', 5)])).toBe(5)
  })

  it('shows the newest play first', () => {
    expect(ids(playsToShow(game, null, false))).toEqual(['e', 'd', 'c', 'b', 'a'])
  })

  it('filters by quarter and to scoring plays', () => {
    expect(ids(playsToShow(game, 2, false))).toEqual(['e', 'd', 'c'])
    expect(ids(playsToShow(game, null, true))).toEqual(['d', 'b'])
    expect(ids(playsToShow(game, 1, true))).toEqual(['b'])
    expect(playsToShow(game, 3, false)).toEqual([])
    expect(playsToShow([], null, true)).toEqual([])
  })
})
