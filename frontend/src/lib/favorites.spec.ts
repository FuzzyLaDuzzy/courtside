import { describe, expect, it } from 'vitest'
import { makeTeam } from '@/test/factories'
import { followedTeamIds, parseFavorites, serializeFavorites, toggleById } from './favorites'

const knicks = makeTeam()
const heat = makeTeam({ id: '14', abbreviation: 'MIA', name: 'Heat', displayName: 'Miami Heat' })
const brunson = { id: '3934672', name: 'Jalen Brunson', headshot: null, position: 'G', team: knicks }
const bam = { id: '4066261', name: 'Bam Adebayo', headshot: null, position: 'C', team: heat }

describe('parseFavorites', () => {
  it('round-trips through storage', () => {
    const saved = serializeFavorites({ teams: [knicks], players: [brunson] })
    expect(parseFavorites(saved)).toEqual({ teams: [knicks], players: [brunson] })
  })

  it('survives missing, corrupt or foreign data', () => {
    for (const text of [null, '', 'not json', '42', '[]', '{"teams": "x"}']) {
      expect(parseFavorites(text)).toEqual({ teams: [], players: [] })
    }
  })

  it('drops invalid entries and duplicates', () => {
    const text = JSON.stringify({
      teams: [knicks, { id: '1' }, null, knicks, { abbreviation: 'X' }],
      players: [brunson, { id: '9' }, { ...brunson, name: 'dupe' }, 'x'],
    })
    const parsed = parseFavorites(text)
    expect(parsed.teams.map((t) => t.id)).toEqual(['18'])
    expect(parsed.players.map((p) => p.name)).toEqual(['Jalen Brunson'])
  })

  it('fills optional team fields', () => {
    const parsed = parseFavorites(JSON.stringify({ teams: [{ id: '5', abbreviation: 'CLE' }] }))
    expect(parsed.teams[0]).toMatchObject({ id: '5', name: 'CLE', displayName: 'CLE', logo: null })
  })
})

describe('followedTeamIds', () => {
  it("includes starred teams and starred players' teams", () => {
    expect([...followedTeamIds({ teams: [knicks], players: [bam] })].sort()).toEqual(['14', '18'])
    expect(followedTeamIds({ teams: [], players: [{ ...bam, team: null }] }).size).toBe(0)
  })
})

describe('toggleById', () => {
  it('adds then removes', () => {
    const once = toggleById([], knicks)
    expect(once).toEqual([knicks])
    expect(toggleById(once, knicks)).toEqual([])
  })
})
