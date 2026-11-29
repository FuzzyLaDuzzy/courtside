import { describe, expect, it } from 'vitest'
import type { TeamRef } from '@/api/types'
import { highlight, matchTeams, normalize } from './search'

const team = (abbreviation: string, location: string, name: string): TeamRef => ({
  id: abbreviation,
  abbreviation,
  name,
  location,
  displayName: `${location} ${name}`,
  color: null,
  altColor: null,
  logo: null,
  logoDark: null,
})

const TEAMS = [
  team('NY', 'New York', 'Knicks'),
  team('NO', 'New Orleans', 'Pelicans'),
  team('BKN', 'Brooklyn', 'Nets'),
  team('GS', 'Golden State', 'Warriors'),
  team('PHI', 'Philadelphia', '76ers'),
  team('POR', 'Portland', 'Trail Blazers'),
  team('LAL', 'Los Angeles', 'Lakers'),
  team('LAC', 'LA', 'Clippers'),
]
const abbrs = (query: string) => matchTeams(TEAMS, query).map((t) => t.abbreviation)

describe('normalize', () => {
  it('lowercases and strips accents and punctuation', () => {
    expect(normalize('  Luka Dončić ')).toBe('luka doncic')
    expect(normalize('Trail-Blazers!')).toBe('trail blazers')
  })
})

describe('matchTeams', () => {
  it('matches nicknames by prefix', () => {
    expect(abbrs('kni')).toEqual(['NY'])
    expect(abbrs('war')).toEqual(['GS'])
  })

  it('matches cities, ranking every team in a shared city', () => {
    expect(abbrs('new')).toEqual(['NO', 'NY'])
    expect(abbrs('los')).toEqual(['LAL'])
  })

  it('understands the league codes and nicknames fans type', () => {
    expect(abbrs('gsw')).toEqual(['GS'])
    expect(abbrs('nyk')).toEqual(['NY'])
    expect(abbrs('sixers')).toEqual(['PHI'])
    expect(abbrs('blazers')).toEqual(['POR'])
    expect(abbrs('dubs')).toEqual(['GS'])
  })

  it('puts an exact abbreviation first', () => {
    expect(abbrs('lac')[0]).toBe('LAC')
  })

  it('matches multi-word queries word by word', () => {
    expect(abbrs('golden war')).toEqual(['GS'])
    expect(abbrs('trail')).toEqual(['POR'])
  })

  it('returns nothing for blank or unmatched input and honours the limit', () => {
    expect(abbrs('   ')).toEqual([])
    expect(abbrs('zzz')).toEqual([])
    expect(matchTeams(TEAMS, 'n', 2)).toHaveLength(2)
  })
})

describe('highlight', () => {
  it('marks matching word prefixes', () => {
    expect(highlight('LeBron James', 'le')).toEqual([
      { text: 'Le', match: true },
      { text: 'Bron', match: false },
      { text: ' ', match: false },
      { text: 'James', match: false },
    ])
  })

  it('handles multi-word queries and no query', () => {
    const marked = highlight('Stephen Curry', 'ste cu').filter((s) => s.match)
    expect(marked.map((s) => s.text)).toEqual(['Ste', 'Cu'])
    expect(highlight('Nets', '')).toEqual([{ text: 'Nets', match: false }])
  })
})
