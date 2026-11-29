// Mirrors backend/app/models.py (camelCase on the wire).

export type GameState = 'pre' | 'in' | 'post' | 'postponed' | 'canceled'
export type GamePhase = 'halftime' | 'end_period'

export interface TeamRef {
  id: string
  abbreviation: string
  name: string
  displayName: string
  location: string | null
  color: string | null
  altColor: string | null
  logo: string | null
  logoDark: string | null
}

export interface GameStatus {
  state: GameState
  phase: GamePhase | null
  period: number
  clock: string | null
  detail: string | null
  completed: boolean
}

export interface Leader {
  athleteId: string
  name: string
  shortName: string
  headshot: string | null
  value: string
  stat: string
}

export interface GameTeam {
  team: TeamRef
  homeAway: 'home' | 'away'
  score: number | null
  winner: boolean | null
  record: string | null
  linescores: number[]
  leader: Leader | null
}

export interface GameSummary {
  id: string
  /** ISO-8601 UTC tip-off */
  date: string | null
  status: GameStatus
  home: GameTeam
  away: GameTeam
  venue: string | null
  broadcast: string | null
  note: string | null
}

export interface Scoreboard {
  /** League day, YYYYMMDD */
  date: string
  games: GameSummary[]
}

export interface Calendar {
  season: string | null
  dates: string[]
}

// ------------------------------------------------------------------ box scores

export interface StatLine {
  minutes: number | null
  points: number | null
  fgm: number | null
  fga: number | null
  tpm: number | null
  tpa: number | null
  ftm: number | null
  fta: number | null
  oreb: number | null
  dreb: number | null
  reb: number | null
  ast: number | null
  stl: number | null
  blk: number | null
  tov: number | null
  pf: number | null
  plusMinus: number | null
}

export interface BoxPlayer {
  id: string
  name: string
  shortName: string
  jersey: string | null
  position: string | null
  headshot: string | null
  starter: boolean
  didNotPlay: boolean
  reason: string | null
  ejected: boolean
  stats: StatLine | null
}

export interface TeamGameStats extends StatLine {
  pointsInPaint: number | null
  fastBreakPoints: number | null
  pointsOffTurnovers: number | null
  largestLead: number | null
}

export interface TeamSeasonStats {
  points: number | null
  pointsAgainst: number | null
  fgPct: number | null
  tpPct: number | null
  rebounds: number | null
  assists: number | null
  steals: number | null
  blocks: number | null
  turnovers: number | null
  streak: string | null
  lastTen: string | null
}

export interface TeamBox {
  teamId: string
  players: BoxPlayer[]
  totals: StatLine | null
  stats: TeamGameStats | null
  season: TeamSeasonStats | null
}

export interface TeamLeaders {
  teamId: string
  leaders: Leader[]
}

export interface GameDetail {
  game: GameSummary
  attendance: number | null
  /** Away first, then home. */
  teams: TeamBox[]
  leaders: TeamLeaders[]
}

// --------------------------------------------------------------------- players

export interface SeasonAverages {
  gamesPlayed: number | null
  minutes: number | null
  points: number | null
  rebounds: number | null
  assists: number | null
  steals: number | null
  blocks: number | null
  turnovers: number | null
  fouls: number | null
  /** Percentages on a 0-100 scale. */
  fgPct: number | null
  tpPct: number | null
  ftPct: number | null
}

export type SeasonType = 'regular' | 'postseason' | 'preseason' | 'other'

export interface PlayerGame {
  id: string
  date: string | null
  opponent: TeamRef | null
  home: boolean | null
  result: 'W' | 'L' | 'T' | null
  teamScore: number | null
  opponentScore: number | null
  seasonType: SeasonType
  note: string | null
  stats: StatLine
}

export interface PlayerProfile {
  id: string
  name: string
  firstName: string | null
  lastName: string | null
  jersey: string | null
  position: string | null
  positionAbbr: string | null
  headshot: string | null
  team: TeamRef | null
  height: string | null
  weight: string | null
  age: number | null
  birthDate: string | null
  birthPlace: string | null
  college: string | null
  draft: string | null
  experience: string | null
  status: string | null
  injury: string | null
}

export interface PlayerDetail {
  profile: PlayerProfile
  season: string | null
  averages: SeasonAverages | null
  career: SeasonAverages | null
  /** Newest first. */
  games: PlayerGame[]
}

// ----------------------------------------------------------------------- teams

export interface TeamRecord {
  overall: string | null
  home: string | null
  road: string | null
  wins: number | null
  losses: number | null
}

export interface RosterPlayer {
  id: string
  name: string
  jersey: string | null
  position: string | null
  positionName: string | null
  headshot: string | null
  height: string | null
  weight: string | null
  age: number | null
  experience: number | null
  injury: string | null
}

export interface TeamDetail {
  team: TeamRef
  record: TeamRecord
  standing: string | null
  venue: string | null
  coach: string | null
  roster: RosterPlayer[]
  /** Newest first. */
  lastGames: GameSummary[]
  /** Soonest first; a live game comes first. */
  nextGames: GameSummary[]
}

export interface TeamList {
  teams: TeamRef[]
}

// ------------------------------------------------------------------- standings

export interface StandingsEntry {
  team: TeamRef
  seed: number | null
  wins: number
  losses: number
  /** 0..1 */
  winPct: number | null
  gamesBehind: number | null
  streak: string | null
  home: string | null
  road: string | null
  lastTen: string | null
  pointsFor: number | null
  pointsAgainst: number | null
  differential: number | null
  clincher: string | null
}

export interface ConferenceStandings {
  id: string
  name: string
  shortName: string
  entries: StandingsEntry[]
}

export interface Standings {
  season: string | null
  conferences: ConferenceStandings[]
}

// ---------------------------------------------------------------------- search

export interface PlayerHit {
  id: string
  name: string
  team: TeamRef | null
  position: string | null
  jersey: string | null
  headshot: string | null
  active: boolean
}

export interface SearchResults {
  query: string
  players: PlayerHit[]
}

// --------------------------------------------------------------------- leaders

export interface LeaderEntry {
  rank: number
  athleteId: string
  name: string
  shortName: string
  headshot: string | null
  position: string | null
  jersey: string | null
  team: TeamRef | null
  value: number | null
  displayValue: string
}

export interface LeaderCategory {
  /** points, rebounds, assists, steals, blocks, threes, fgPct, tpPct, ftPct, doubleDoubles, minutes */
  key: string
  label: string
  title: string
  leaders: LeaderEntry[]
}

export interface LeagueLeaders {
  season: string | null
  categories: LeaderCategory[]
}
