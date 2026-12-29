/**
 * ESPN's news and the league's official moves. Only the app reads these: unlike the rest of this
 * folder, the servers have no copy of it.
 */
import type { Move, NewsStory } from '@/api/types'
import { dayInZone, LEAGUE_TZ } from '@/lib/dates'
import { mapTeam } from './mappers'
import { dicts, dig, isDict, toDatetime, toStr } from './parse'

/** Game previews, recaps and clips are left out: the game pages have the games. */
const STORIES = new Set(['Story', 'HeadlineNews'])
/** ESPN's betting stories are filed under it too. */
const isFantasy = (article: unknown) => dicts(dig(article, 'categories')).some((c) => c.type === 'league' && toStr(c.description)?.startsWith('Fantasy'))

/** The story's own picture (clips are on another host), at twice the biggest size shown. */
function picture(article: unknown): string | null {
  for (const image of dicts(dig(article, 'images'))) {
    const path = /^https:\/\/a\.espncdn\.com(\/[^?#&]+)$/.exec(toStr(image.url) ?? '')?.[1]
    if (path) return `https://a.espncdn.com/combiner/i?img=${path}&w=352&h=198&scale=crop`
  }
  return null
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
    stories.push({ id, headline, summary: toStr(article.description), published, url, image: picture(article) })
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
