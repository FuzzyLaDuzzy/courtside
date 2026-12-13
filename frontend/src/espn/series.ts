/** Season series, every meeting of the two teams this season (or this playoff round): a copy of backend/app/providers/espn/series.py. */
import type { GameState, SeasonSeries, SeriesGame } from '@/api/types'
import { asDict, type Dict, dicts, dig, toBool, toInt, toStr } from './parse'

function game(event: Dict): SeriesGame | null {
  const teams = new Map(dicts(event.competitors).map((c) => [toStr(c.homeAway), c]))
  const away = teams.get('away') ?? {}
  const home = teams.get('home') ?? {}
  const gameId = toStr(event.id)
  const date = toStr(event.date)
  const awayId = toStr(dig(away, 'team', 'id'))
  const homeId = toStr(dig(home, 'team', 'id'))
  if (!(gameId && date && awayId && homeId)) return null
  const status = asDict(event.statusType)
  const state = toStr(status.state) ?? toStr(event.status) ?? 'pre'
  const played = state !== 'pre' // ESPN scores games not yet played 0-0
  const winner = [away, home].find((c) => toBool(c.winner))
  return {
    id: gameId,
    date,
    state: state as GameState, // the server passes ESPN's state on as it is
    status: toStr(status.shortDetail) ?? toStr(status.description) ?? '',
    awayId,
    homeId,
    awayScore: played ? toInt(away.score) : null,
    homeScore: played ? toInt(home.score) : null,
    winnerId: winner ? toStr(dig(winner, 'team', 'id')) : null,
  }
}

/** In ESPN's order: in the playoffs that can be the round and the regular season. */
export function mapSeasonSeries(raw: unknown): SeasonSeries[] {
  const found: SeasonSeries[] = []
  for (const entry of dicts(asDict(raw).seasonseries)) {
    const games = dicts(entry.events)
      .map(game)
      .filter((g) => g !== null)
    if (games.length) {
      found.push({
        title: toStr(entry.title) ?? toStr(entry.description) ?? 'Season series',
        summary: toStr(entry.summary),
        games,
      })
    }
  }
  return found
}
