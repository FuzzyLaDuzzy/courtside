import { describe, expect, it } from 'vitest'
import { makeGame, makeTeam } from '@/test/factories'
import { fmtGamesBehind, fmtWinPct, fromTeamView, streakTone, zone } from './standings'

describe('standings formatting', () => {
  it('places seeds in playoff, play-in and out zones', () => {
    expect([1, 6, 7, 10, 11, 15].map(zone)).toEqual(['playoff', 'playoff', 'playin', 'playin', 'out', 'out'])
    expect(zone(null)).toBe('out')
  })

  it('formats win percentage without a leading zero', () => {
    expect(fmtWinPct(0.8)).toBe('.800')
    expect(fmtWinPct(0.6667)).toBe('.667')
    expect(fmtWinPct(1)).toBe('1.000')
    expect(fmtWinPct(0)).toBe('.000')
    expect(fmtWinPct(null)).toBe('–')
  })

  it('formats games behind', () => {
    expect(fmtGamesBehind(0)).toBe('–')
    expect(fmtGamesBehind(0.5)).toBe('0.5')
    expect(fmtGamesBehind(3)).toBe('3')
    expect(fmtGamesBehind(14.5)).toBe('14.5')
    expect(fmtGamesBehind(null)).toBe('–')
  })

  it('reads streak direction', () => {
    expect(streakTone('W5')).toBe('win')
    expect(streakTone('l2')).toBe('loss')
    expect(streakTone('-')).toBeNull()
    expect(streakTone(null)).toBeNull()
  })
})

describe('fromTeamView', () => {
  const final = makeGame({
    status: { state: 'post', period: 4 },
    home: { ...makeGame().home, team: makeTeam({ id: '18', abbreviation: 'NY' }), score: 105 },
    away: { ...makeGame().away, team: makeTeam({ id: '14', abbreviation: 'MIA' }), score: 108 },
  })

  it('reports a home loss', () => {
    const view = fromTeamView(final, '18')
    expect(view).toMatchObject({ isHome: true, teamScore: 105, opponentScore: 108, result: 'L' })
    expect(view.opponent.team.abbreviation).toBe('MIA')
  })

  it('reports the same game as an away win for the other side', () => {
    expect(fromTeamView(final, '14')).toMatchObject({ isHome: false, teamScore: 108, result: 'W' })
  })

  it('has no result before or during the game', () => {
    expect(fromTeamView(makeGame(), '18').result).toBeNull()
    expect(fromTeamView({ ...final, status: { ...final.status, state: 'in' } }, '18').result).toBeNull()
  })
})
