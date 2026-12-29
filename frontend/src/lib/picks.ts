import type { GameSummary, SeasonSimInput } from '@/api/types'
import { homeWinChance, type Winner } from '@/sim/season'
import { isDay } from './dates'
import { currentSeason } from './sim'

/** Who you think wins a game, next to what the model thought (the playoff odds' model). */
export interface Pick {
  /** League day, YYYYMMDD. */
  day: string
  side: Winner
  /** The model's chance of a home win, as it stood before tip-off; null when it hadn't loaded by then. */
  model: number | null
  /** Once the game is over. */
  winner: Winner | null
}

/** By game id. */
export type Picks = Record<string, Pick>

const isSide = (value: unknown): value is Winner => value === 'home' || value === 'away'

/** Read saved picks, tolerating anything (hand edits, garbage). */
export function parsePicks(text: string | null): Picks {
  let data: unknown
  try {
    data = JSON.parse(text ?? '{}')
  } catch {
    return {}
  }
  const picks: Picks = {}
  for (const [id, raw] of Object.entries(data ?? {}) as [string, Partial<Pick> | null][]) {
    if (!raw || !isDay(raw.day) || !isSide(raw.side)) continue
    const { model, winner } = raw
    picks[id] = {
      day: raw.day,
      side: raw.side,
      model: typeof model === 'number' && model >= 0 && model <= 1 ? model : null,
      winner: isSide(winner) ? winner : null,
    }
  }
  return picks
}

/** Until tip-off. */
export const canPick = (game: GameSummary, now: number) => game.status.state === 'pre' && !!game.date && Date.parse(game.date) > now

/** The model's chance of a home win; null for teams it doesn't rate. */
export function modelChance(input: SeasonSimInput | null, game: GameSummary): number | null {
  const [home, away] = [game.home.team.id, game.away.team.id]
  const rated = (id: string) => input?.teams.some((t) => t.team.id === id)
  return input && rated(home) && rated(away) ? homeWinChance(input, home, away) : null
}

/** The picks after a look at these games: the model's word until tip-off, then the result. The same object when nothing changed. */
export function updatePicks(picks: Picks, games: GameSummary[], input: SeasonSimInput | null, now: number): Picks {
  const next = { ...picks }
  let changed = false
  for (const game of games) {
    const pick = picks[game.id]
    if (!pick || pick.winner) continue
    const { state } = game.status
    if (state === 'postponed' || state === 'canceled') {
      delete next[game.id]
      changed = true
      continue
    }
    const { score: home } = game.home
    const { score: away } = game.away
    const winner = state === 'post' && home !== null && away !== null && home !== away ? (home > away ? 'home' : 'away') : null
    const model = canPick(game, now) ? (modelChance(input, game) ?? pick.model) : pick.model
    if (winner === pick.winner && model === pick.model) continue
    next[game.id] = { ...pick, model, winner }
    changed = true
  }
  return changed ? next : picks
}

export interface PickRecord {
  won: number
  lost: number
}

/** Who the model has winning. */
export const modelSide = (chance: number): Winner => (chance >= 0.5 ? 'home' : 'away')

/** Your record and the model's (on the picks it had a say in) in one season. */
export function pickRecord(picks: Picks, season: number): { you: PickRecord; model: PickRecord } {
  const record = { you: { won: 0, lost: 0 }, model: { won: 0, lost: 0 } }
  for (const { day, side, model, winner } of Object.values(picks)) {
    if (!winner || currentSeason(day) !== season) continue
    record.you[side === winner ? 'won' : 'lost'] += 1
    if (model !== null) record.model[modelSide(model) === winner ? 'won' : 'lost'] += 1
  }
  return record
}

/** Days up to today with a pick still waiting for its result. */
export const openDays = (picks: Picks, today: string) =>
  [...new Set(Object.values(picks).flatMap((p) => (!p.winner && p.day <= today ? [p.day] : [])))].sort()
