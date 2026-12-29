import type { Move } from '@/api/types'

/** Moves in day groups, keeping their order. */
export function movesByDay(moves: Move[]): { day: string; moves: Move[] }[] {
  const days = new Map<string, Move[]>()
  for (const move of moves) days.set(move.day, [...(days.get(move.day) ?? []), move])
  return [...days].map(([day, moves]) => ({ day, moves }))
}
