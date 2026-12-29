import { describe, expect, it } from 'vitest'
import type { Move, TeamRef } from '@/api/types'
import { teamMoves } from './news'

const team = (id: string, location: string, name: string) => ({ id, location, name, displayName: `${location} ${name}` }) as TeamRef
const WASHINGTON = team('27', 'Washington', 'Wizards')
const DALLAS = team('6', 'Dallas', 'Mavericks')
const CLIPPERS = team('12', 'LA', 'Clippers')
const LAKERS = team('13', 'Los Angeles', 'Lakers')
const NUGGETS = team('7', 'Denver', 'Nuggets')
const move = (by: TeamRef, text: string, day = '20261217'): Move => ({ day, team: by, text, trade: /acquired/i.test(text) })
const texts = (moves: Move[], of: TeamRef) => teamMoves(moves, of).map((m) => m.text)

describe("a team's moves", () => {
  it('are its own, and the trades another team is listed with', () => {
    const signed = move(WASHINGTON, 'Signed G Sam Guard.')
    const deal = move(NUGGETS, 'Acquired G Al Point from Washington in exchange for F Bo Wing.')
    expect(teamMoves([signed, deal], WASHINGTON)).toEqual([signed, deal])
    expect(teamMoves([signed, deal], DALLAS)).toEqual([])
  })

  it.each([
    ['Acquired F Bo Wing from the L.A. Clippers.', CLIPPERS, true],
    ['Acquired F Bo Wing from the L.A. Clippers.', LAKERS, false],
    ['Acquired draft considerations from LA Clippers.', CLIPPERS, true],
    ['Acquired Washington G Al Point and Dallas F Bo Wing in a three-team trade.', DALLAS, true],
    ['Acquired G Al Point in a three-team trade. Dallas received a pick, while Washington received cash.', WASHINGTON, true],
    ['Acquired F Bo Wing from the Dallas Mavericks.', DALLAS, true],
    ['Acquired F P.J. Washington from Dallas.', WASHINGTON, false],
    ['Acquired F Dallas Forward and G Al Washington from the L.A. Lakers.', DALLAS, false],
  ])('%s (%o)', (text, of, listed) => {
    expect(texts([move(NUGGETS, text)], of)).toHaveLength(listed ? 1 : 0)
  })

  it('leave out signings of players named like the city', () => {
    expect(texts([move(NUGGETS, 'Waived F Tom Reed and Dallas Forward.')], DALLAS)).toEqual([])
  })

  it('have a trade once when ESPN wrote it down for both teams', () => {
    const own = move(DALLAS, 'Acquired F Bo Wing from Denver.')
    const theirs = move(NUGGETS, 'Acquired G Al Point from Dallas.')
    expect(teamMoves([theirs, own], DALLAS)).toEqual([own])
    const another = move(NUGGETS, 'Acquired C Cy Post from Dallas.', '20261201')
    expect(teamMoves([own, another], DALLAS)).toEqual([own, another])
  })
})
