import type { Move, TeamRef } from '@/api/types'

/** Moves in day groups, keeping their order. */
export function movesByDay(moves: Move[]): { day: string; moves: Move[] }[] {
  const days = new Map<string, Move[]>()
  for (const move of moves) days.set(move.day, [...(days.get(move.day) ?? []), move])
  return [...days].map(([day, moves]) => ({ day, moves }))
}

/**
 * How ESPN names a team inside another's trade: by its city ("from Brooklyn"), or "the L.A. Clippers".
 * The word before it tells a city from a player ("F P.J. Washington").
 * ponytail: "and Dallas Forward" would still pass for Dallas; ESPN's text has no marks to tell them apart.
 */
function named(team: TeamRef): RegExp {
  const name = !team.location || /^(LA|Los Angeles)$/.test(team.location) ? team.name : `(?:^|[a-z]\\. |\\b(?:from|to|with|and|while|Acquired) (?:the )?)${team.location}`
  return new RegExp(`${name}\\b`)
}

/**
 * A team's own moves, and the trades with it that ESPN wrote down for another team: it lists most
 * trades once. Where both teams have one that day, only the team's own.
 */
export function teamMoves(moves: Move[], team: TeamRef): Move[] {
  const name = named(team)
  const tradedOn = (day: string, other: TeamRef) => moves.some((m) => m.trade && m.day === day && m.team.id === team.id && named(other).test(m.text))
  return moves.filter((m) => m.team.id === team.id || (m.trade && name.test(m.text) && !tradedOn(m.day, m.team)))
}
