import type { TeamRef } from '@/api/types'

export interface FavoritePlayer {
  id: string
  name: string
  headshot: string | null
  position: string | null
  team: TeamRef | null
}

export interface Favorites {
  teams: TeamRef[]
  players: FavoritePlayer[]
}

export const EMPTY_FAVORITES: Favorites = Object.freeze({ teams: [], players: [] }) as unknown as Favorites

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null)

function parseTeam(raw: unknown): TeamRef | null {
  if (!isObject(raw)) return null
  const id = str(raw.id)
  const abbreviation = str(raw.abbreviation)
  if (!id || !abbreviation) return null
  const name = str(raw.name) ?? abbreviation
  return {
    id,
    abbreviation,
    name,
    displayName: str(raw.displayName) ?? name,
    location: str(raw.location),
    color: str(raw.color),
    altColor: str(raw.altColor),
    logo: str(raw.logo),
    logoDark: str(raw.logoDark),
  }
}

function parsePlayer(raw: unknown): FavoritePlayer | null {
  if (!isObject(raw)) return null
  const id = str(raw.id)
  const name = str(raw.name)
  if (!id || !name) return null
  return { id, name, headshot: str(raw.headshot), position: str(raw.position), team: parseTeam(raw.team) }
}

function unique<T extends { id: string }>(items: (T | null)[]): T[] {
  const seen = new Set<string>()
  return items.filter((item): item is T => !!item && !seen.has(item.id) && !!seen.add(item.id))
}

/** Read saved favorites, tolerating anything (old versions, hand edits, garbage). */
export function parseFavorites(text: string | null): Favorites {
  if (!text) return { teams: [], players: [] }
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { teams: [], players: [] }
  }
  if (!isObject(data)) return { teams: [], players: [] }
  return {
    teams: unique(Array.isArray(data.teams) ? data.teams.map(parseTeam) : []),
    players: unique(Array.isArray(data.players) ? data.players.map(parsePlayer) : []),
  }
}

export function serializeFavorites(favorites: Favorites): string {
  return JSON.stringify({ version: 1, teams: favorites.teams, players: favorites.players })
}

/** Teams whose games should be pinned: starred teams plus the teams of starred players. */
export function followedTeamIds(favorites: Favorites): Set<string> {
  const ids = new Set(favorites.teams.map((t) => t.id))
  for (const player of favorites.players) if (player.team) ids.add(player.team.id)
  return ids
}

export function toggleById<T extends { id: string }>(list: readonly T[], item: T): T[] {
  return list.some((x) => x.id === item.id) ? list.filter((x) => x.id !== item.id) : [...list, item]
}
