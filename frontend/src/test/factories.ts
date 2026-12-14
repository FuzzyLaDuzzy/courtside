import type { GameStatus, GameSummary, GameTeam, SimPlayer, TeamRef } from '@/api/types'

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

/** A player's season averages for the sims: all zero but what's given. */
export const makeSimPlayer = (fields: Partial<SimPlayer> & Pick<SimPlayer, 'id'>): SimPlayer => ({
  name: fields.id,
  shortName: fields.id,
  position: null,
  headshot: null,
  games: 0,
  minutes: 0,
  points: 0,
  fgm: 0,
  fga: 0,
  tpm: 0,
  tpa: 0,
  ftm: 0,
  fta: 0,
  reb: 0,
  ast: 0,
  stl: 0,
  blk: 0,
  tov: 0,
  injury: null,
  traded: false,
  left: false,
  ...fields,
})
