import type { GameStatus, GameSummary, GameTeam, TeamRef } from '@/api/types'

export function makeTeam(overrides: Partial<TeamRef> = {}): TeamRef {
  return {
    id: '18',
    abbreviation: 'NY',
    name: 'Knicks',
    displayName: 'New York Knicks',
    location: 'New York',
    color: '#1d428a',
    altColor: '#f58426',
    logo: null,
    logoDark: null,
    ...overrides,
  }
}

function makeSide(homeAway: 'home' | 'away', overrides: Partial<GameTeam> = {}): GameTeam {
  return {
    team: makeTeam(homeAway === 'away' ? { id: '14', abbreviation: 'MIA', name: 'Heat' } : {}),
    homeAway,
    score: null,
    winner: null,
    record: null,
    linescores: [],
    leader: null,
    ...overrides,
  }
}

export function makeGame(
  overrides: Partial<Omit<GameSummary, 'status'>> & { status?: Partial<GameStatus> } = {},
): GameSummary {
  const { status, ...rest } = overrides
  return {
    id: '1',
    date: '2026-11-29T00:30:00Z',
    venue: null,
    broadcast: null,
    note: null,
    home: makeSide('home'),
    away: makeSide('away'),
    ...rest,
    status: { state: 'pre', phase: null, period: 0, clock: null, detail: null, completed: false, ...status },
  }
}
