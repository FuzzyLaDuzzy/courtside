import type { BestLine, GameDetail, GameRecap, GameSummary, StatLine } from '@/api/types'
import type { Winner } from '@/sim/season'
import { shiftDay } from './dates'
import { topPerformers } from './stats'

/** How many performances a recap shows; no game can have more of them. */
const BEST = 8

/** What a day's recap takes from a game's summary. */
export function recapGame(detail: GameDetail): GameRecap {
  const first = detail.winProbability?.points[0]
  return {
    gameId: detail.game.id,
    rating: detail.rating ?? null,
    // Before any basket: a chart that starts later can't say who was expected to win.
    homeChance: first && first.homeScore + first.awayScore === 0 ? first.home : null,
    best: detail.teams
      .flatMap((box) =>
        topPerformers(box, BEST).map(({ player: { id, name, headshot }, stats, score }) => ({ id, name, headshot, teamId: box.teamId, stats, score })),
      )
      .sort((a, b) => b.score - a.score)
      .slice(0, BEST),
  }
}

/** The best performances of a day, best first. */
export const bestLines = (games: GameRecap[]): (BestLine & { gameId: string })[] =>
  games
    .flatMap(({ gameId, best }) => best.map((line) => ({ ...line, gameId })))
    .sort((a, b) => b.score - a.score)
    .slice(0, BEST)

/** The highest rated game, if any is rated. */
export function gameOfTheNight(games: GameRecap[]): GameRecap | null {
  const rated = games.filter((g) => g.rating?.score != null).sort((a, b) => b.rating!.score! - a.rating!.score!)
  return rated[0] ?? null
}

/** The winner with the lowest chance at tip-off; null when every favorite won. */
export function biggestUpset(games: GameSummary[], recaps: GameRecap[]): { gameId: string; side: Winner; chance: number } | null {
  const chances = new Map(recaps.map((r) => [r.gameId, r.homeChance]))
  const upsets = games.flatMap((game) => {
    const home = chances.get(game.id)
    if (home == null) return []
    const side: Winner = (game.home.score ?? 0) > (game.away.score ?? 0) ? 'home' : 'away'
    return [{ gameId: game.id, side, chance: side === 'home' ? home : 1 - home }]
  })
  return upsets.filter((u) => u.chance < 0.5).sort((a, b) => a.chance - b.chance)[0] ?? null
}

/** Today once its games are all over (the app's day ends at 6 am Eastern), otherwise the last day with games before it. */
export function lastNight(today: string, games: GameSummary[], gameDays: ReadonlySet<string> | null): string {
  const played = games.filter(({ status: { state } }) => state !== 'postponed' && state !== 'canceled')
  if (played.length && played.every((g) => g.status.state === 'post')) return today
  return [...(gameDays ?? [])].filter((day) => day < today).at(-1) ?? shiftDay(today, -1)
}

/** "3 REB · 9 AST · 2 STL": steals and blocks only from two. */
export const otherStats = ({ reb, ast, stl, blk }: StatLine) =>
  [`${reb ?? 0} REB`, `${ast ?? 0} AST`, ...((stl ?? 0) > 1 ? [`${stl} STL`] : []), ...((blk ?? 0) > 1 ? [`${blk} BLK`] : [])].join(' · ')
