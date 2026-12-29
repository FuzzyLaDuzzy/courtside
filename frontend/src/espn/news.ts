/**
 * ESPN's news and the league's official moves. Only the app reads these: unlike the rest of this
 * folder, the servers have no copy of it.
 */
import type { Move, NewsStory, TeamRef } from '@/api/types'
import { dayInZone, LEAGUE_TZ } from '@/lib/dates'
import { HEADSHOT_SMALL, mapTeam, sizedImage } from './mappers'
import { asDict, dicts, dig, isDict, toDatetime, toStr } from './parse'

/** Game previews, recaps and clips are left out: the game pages have the games. */
const STORIES = new Set(['Story', 'HeadlineNews'])
/** ESPN's betting stories are filed under it too. */
const isFantasy = (article: unknown) => dicts(dig(article, 'categories')).some((c) => c.type === 'league' && toStr(c.description)?.startsWith('Fantasy'))

const IMAGES = 'https://a.espncdn.com'

/** The story's own picture (clips are on another host), at twice the size shown in a list and across a page. */
function pictures(article: unknown): Pick<NewsStory, 'image' | 'photo'> {
  for (const image of dicts(dig(article, 'images'))) {
    const path = /^https:\/\/a\.espncdn\.com(\/[^?#&]+)$/.exec(toStr(image.url) ?? '')?.[1]
    if (!path) continue
    const sized = (w: number, h: number) => `${IMAGES}/combiner/i?img=${path}&w=${w}&h=${h}&scale=crop`
    return { image: sized(352, 198), photo: sized(1296, 729) }
  }
  return { image: null, photo: null }
}

/** ESPN numbers teams and players per sport: another sport's 20 isn't the 76ers. */
const NBA_SPORT = 46

/** The NBA teams and players a story is tagged with, once each. */
function subjects(article: unknown): Pick<NewsStory, 'teams' | 'players'> {
  const teams = new Map<string, TeamRef>()
  const players = new Map<string, NewsStory['players'][number]>()
  for (const tag of dicts(dig(article, 'categories'))) {
    if (tag.sportId !== NBA_SPORT) continue
    const name = toStr(tag.description)
    if (tag.type === 'team') {
      const raw = asDict(tag.team)
      const file = `${toStr(raw.abbreviation)?.toLowerCase()}.png`
      const logos = { logo: `${IMAGES}/i/teamlogos/nba/500/${file}`, logoDark: `${IMAGES}/i/teamlogos/nba/500-dark/scoreboard/${file}` }
      const team = mapTeam({ ...raw, displayName: name, ...logos })
      if (team) teams.set(team.id, team)
    } else if (tag.type === 'athlete') {
      const id = toStr(dig(tag, 'athlete', 'id'))
      if (id && name) players.set(id, { id, name, headshot: sizedImage(`${IMAGES}/i/headshots/nba/players/full/${id}.png`, ...HEADSHOT_SMALL) })
    }
  }
  return { teams: [...teams.values()], players: [...players.values()] }
}

/** Newest first; null when the answer has no list of articles at all. */
export function mapNews(raw: unknown): NewsStory[] | null {
  if (!isDict(raw) || !Array.isArray(raw.articles)) return null
  const stories: NewsStory[] = []
  for (const article of dicts(raw.articles)) {
    const id = toStr(article.id)
    const headline = toStr(article.headline)
    const published = toDatetime(article.published)
    const url = toStr(dig(article, 'links', 'web', 'href'))
    if (!STORIES.has(String(article.type)) || isFantasy(article)) continue
    if (!id || !headline || !published || !url?.startsWith('https://')) continue
    stories.push({ id, headline, summary: toStr(article.description), published, url, ...pictures(article), byline: toStr(article.byline), ...subjects(article) })
  }
  return stories.sort((a, b) => Date.parse(b.published) - Date.parse(a.published))
}

/** In ESPN's order, newest first; null when the answer has no list of moves at all. */
export function mapMoves(raw: unknown): Move[] | null {
  if (!isDict(raw) || !Array.isArray(raw.transactions)) return null
  const moves: Move[] = []
  for (const move of dicts(raw.transactions)) {
    const date = toDatetime(move.date)
    const team = mapTeam(move.team)
    const text = toStr(move.description)
    // Every trade of 2026 has one of these words, and nothing else does.
    if (date && team && text) moves.push({ day: dayInZone(new Date(date), LEAGUE_TZ), team, text, trade: /\b(acquired|traded)\b/i.test(text) })
  }
  return moves
}
