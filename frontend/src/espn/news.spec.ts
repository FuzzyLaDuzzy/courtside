import { describe, expect, it } from 'vitest'
import { espnNews, espnTransactions } from '@/test/news'
import { mapMoves, mapNews } from './news'

describe('news', () => {
  it('keeps the stories, newest first: no previews, recaps, videos or fantasy and betting', () => {
    expect(mapNews(espnNews())!.map((s) => s.id)).toEqual(['3', '7', '2', '8'])
  })

  it('a story: title, summary, when, where it opens, and its picture at the size shown', () => {
    expect(mapNews(espnNews())![2]).toEqual({
      id: '2',
      headline: 'Five questions for the new year',
      summary: 'Summary of story 2.',
      published: '2026-12-29T12:00:00Z',
      url: 'https://www.espn.com/nba/story/_/id/2/story',
      image: 'https://a.espncdn.com/combiner/i?img=/photo/2026/1229/r2_608x342_16-9.jpg&w=352&h=198&scale=crop',
      photo: 'https://a.espncdn.com/combiner/i?img=/photo/2026/1229/r2_608x342_16-9.jpg&w=1296&h=729&scale=crop',
      byline: null,
      teams: [],
      players: [],
    })
  })

  it("takes the story's own picture before a clip's, and does without when there is none", () => {
    const [first, second] = mapNews(espnNews())!
    expect(first!.image).toContain('/photo/2026/1229/r3_')
    expect(second!.image).toBeNull()
    expect(second!.photo).toBeNull()
  })

  it("who it's about, once each: NBA teams and players only, since other sports use the same numbers", () => {
    const [story] = mapNews(espnNews())!
    expect(story!.byline).toBe('Robin Reporter')
    expect(story!.teams.map((t) => [t.id, t.abbreviation, t.displayName])).toEqual([
      ['18', 'NY', 'New York Knicks'],
      ['14', 'MIA', 'Miami Heat'],
    ])
    expect(story!.teams[0]!.logo).toBe('https://a.espncdn.com/combiner/i?img=/i/teamlogos/nba/500/ny.png&w=128&h=128')
    expect(story!.teams[0]!.logoDark).toBe('https://a.espncdn.com/combiner/i?img=/i/teamlogos/nba/500-dark/scoreboard/ny.png&w=128&h=128')
    expect(story!.players).toEqual([
      { id: '3934672', name: 'Jalen Brunson', headshot: 'https://a.espncdn.com/combiner/i?img=/i/headshots/nba/players/full/3934672.png&w=160&h=116' },
    ])
  })

  it('leaves out a story with no title, or with an address that is not a web page', () => {
    const raw = espnNews()
    raw.articles[1]!.headline = ' '
    raw.articles[2]!.links.web.href = 'javascript:alert(1)'
    expect(mapNews(raw)!.map((s) => s.id)).toEqual(['7', '8'])
  })

  it('an answer without a list is no answer; an empty list is a quiet day', () => {
    expect(mapNews({ code: 500 })).toBeNull()
    expect(mapNews({ articles: [null, 'x', {}] })).toEqual([])
  })
})

describe('moves', () => {
  it("each move: its league day, team and text, in ESPN's order", () => {
    const moves = mapMoves(espnTransactions())!
    expect(moves.map((m) => m.day)).toEqual(['20261228', '20261217', '20261217', '20261108', '20261005'])
    expect(moves[0]).toMatchObject({ text: 'Waived G Sam Example.', team: { id: '14', abbreviation: 'MIA', displayName: 'Miami Heat' } })
    expect(moves[0]!.team.logo).toContain('combiner')
  })

  it('knows the trades', () => {
    expect(mapMoves(espnTransactions())!.map((m) => m.trade)).toEqual([false, true, false, true, false])
  })

  it('leaves out a move with no team, text or date', () => {
    const raw = { transactions: [...espnTransactions().transactions, { date: '2026-12-01T08:00Z', description: 'Waived.' }, { team: { id: '1' } }, null] }
    expect(mapMoves(raw)).toHaveLength(5)
    expect(mapMoves({})).toBeNull()
  })
})
