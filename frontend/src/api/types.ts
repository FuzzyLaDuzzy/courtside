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

/** The home team's chance of winning (0..1) after a play. */
export interface WinProbPoint {
  /** Seconds of game time played. */
  elapsed: number
  home: number
  period: number
  clock: string | null
  homeScore: number
  awayScore: number
}

export interface WinProbability {
  pregameHome: number | null
  points: WinProbPoint[]
}

/** One line of the play-by-play, with the score after it. */
export interface Play {
  id: string
  period: number
  clock: string
  /** None for end of period, official timeouts and reviews. */
  teamId: string | null
  text: string
  scoring: boolean
  awayScore: number
  homeScore: number
}

export interface InjuredPlayer {
  id: string
  name: string
  /** "Out (Groin)", like a player's profile. */
  injury: string
}

/** A team's injury report as ESPN has it today (not as it was on game day). */
export interface TeamInjuries {
  teamId: string
  players: InjuredPlayer[]
}

export interface SeriesGame {
  id: string
  date: string
  state: GameState
  /** ESPN's short status: "Final", "Final/OT", "Postponed", a tip-off time. */
  status: string
  awayId: string
  homeId: string
  /** Null before tip-off. */
  awayScore: number | null
  homeScore: number | null
  winnerId: string | null
}

/** Every meeting of the two teams in a season (or a playoff round). */
export interface SeasonSeries {
  title: string
  /** "MIA leads series 1-0". */
  summary: string | null
  games: SeriesGame[]
}

/** A scoring run: one team outscoring the other by 8 or more (10-0, 12-2, 16-5). */
export interface Run {
  teamId: string
  /** Scored by the team on the run, and by the other team meanwhile. */
  points: number
  allowed: number
  /** Seconds of game time. */
  startElapsed: number
  endElapsed: number
  startPeriod: number
  startClock: string
  endPeriod: number
  endClock: string
  homeBefore: number
  awayBefore: number
  homeAfter: number
  awayAfter: number
  /** A live game, and nobody has stopped it yet. */
  ongoing: boolean
}

/** How exciting a game was: a 0-10 rating once it's over; close late and runs while it's live. */
export interface GameRating {
  gameId: string
  final: boolean
  score: number | null
  /** "Instant classic", "Thriller", "Good game", "Comfortable", "Close at the end", "Never in doubt", "Blowout" */
  label: string | null
  /** "Overtime", "Comeback", "Down to the wire", "12 lead changes" */
  tags: string[]
  leadChanges: number
  /** The winner's lowest chance of winning along the way. */
  winnerLowest: number | null
  /** Live: within 5 points with 5 minutes or less left (or in overtime). */
  closeLate: boolean
  /** Live: a run still going. */
  currentRun: Run | null
}

export interface DayRatings {
  date: string
  games: GameRating[]
}

/** One player's night, in a day's recap. */
export interface BestLine {
  id: string
  name: string
  headshot: string | null
  teamId: string
  stats: StatLine
  /** Game score: what the recap ranks by. */
  score: number
}

/** What a day's recap takes from a finished game's summary. */
export interface GameRecap {
  gameId: string
  rating: GameRating | null
  /** The home team's chance of winning at tip-off (ESPN's model). */
  homeChance: number | null
  /** The game's best performances, best first. */
  best: BestLine[]
}

export interface DayRecap {
  date: string
  games: GameRecap[]
}

/** A field-goal attempt and where on the half court it was taken from. */
export interface Shot {
  /** The play's id. */
  id: string
  teamId: string
  playerId: string | null
  player: string | null
  /** Feet across the court, 0-50 (the basket is at 25). */
  x: number
  /** Feet from the baseline (the basket is at 5.25). */
  y: number
  made: boolean
  /** 2 or 3. */
  points: number
  period: number
  clock: string
  description: string | null
}

export interface GameDetail {
  game: GameSummary
  attendance: number | null
  /** Away first, then home. */
  teams: TeamBox[]
  leaders: TeamLeaders[]
  winProbability: WinProbability | null
  /** Every field-goal attempt so far, in play order (free throws have no spot on the court). */
  shots?: Shot[]
  /** How exciting it was (or is): see GameRating. */
  rating?: GameRating | null
  /** The biggest scoring runs, in game order. */
  runs?: Run[]
  /** Every play so far, in game order. */
  plays?: Play[]
  /** Today's injury report, away then home: only meaningful before tip-off. */
  injuries?: TeamInjuries[]
  series?: SeasonSeries[]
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

/** Every game of a team's season, in date order (regular season, then playoffs). */
export interface TeamSchedule {
  team: TeamRef
  games: GameSummary[]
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

// -------------------------------------------------------------------------- AI

export interface AIStatus {
  enabled: boolean
  provider: string | null
  model: string | null
}

export interface GameStory {
  gameId: string
  kind: 'recap' | 'live' | 'preview'
  text: string
  model: string
  generatedAt: string
}

export interface AskRequest {
  question: string
  gameId?: string
  playerId?: string
  teamId?: string
}

export interface AskAnswer {
  question: string
  answer: string
  model: string
  sources: string[]
}

// ----------------------------------------------------------------- simulations

export interface SimTeam {
  team: TeamRef
  conference: string
  wins: number
  losses: number
  /** Points per game better than an average team, on a neutral floor. */
  rating: number
  /** Standard deviation of that rating. */
  uncertainty: number
  gamesLeft: number
  /** Games not on the schedule yet (NBA Cup knockout dates); played against an average opponent. */
  unscheduled?: number
  division?: string | null
  /** Season points scored minus allowed. */
  pointDiff?: number
}

export interface SimGame {
  id: string
  date: string | null
  home: string
  away: string
}

/** One game of a season, as the odds and the accuracy replay read it. */
export interface SeasonGame {
  id: string
  date: string | null
  home: string
  away: string
  state: GameState
  homeScore: number | null
  awayScore: number | null
}

export interface SeasonSimInput {
  season: string | null
  updated: string
  homeCourt: number
  gameSd: number
  teams: SimTeam[]
  remaining: SimGame[]
  /** headToHead[i][j]: wins by teams[i] over teams[j] so far. */
  headToHead?: number[][]
}

/** Per-game averages for a team, or for its opponents. */
export interface TeamRates {
  games: number
  points: number
  fgm: number
  fga: number
  tpm: number
  tpa: number
  ftm: number
  fta: number
  oreb: number
  dreb: number
  ast: number
  tov: number
  stl: number
  blk: number
}

export interface SimPlayer {
  id: string
  name: string
  shortName: string
  position: string | null
  headshot: string | null
  games: number
  minutes: number
  points: number
  fgm: number
  fga: number
  tpm: number
  tpa: number
  ftm: number
  fta: number
  reb: number
  ast: number
  stl: number
  blk: number
  tov: number
  injury: string | null
  /** Played for more than one team that season (numbers are for this team). */
  traded?: boolean
  /** Finished the season with another team. */
  left?: boolean
}

export interface MatchupTeam {
  team: TeamRef
  record: string | null
  offense: TeamRates
  /** What opponents average against this team. */
  defense: TeamRates
  players: SimPlayer[]
}

export interface Matchup {
  away: MatchupTeam
  home: MatchupTeam
  league: TeamRates
  homeCourt: number
}

// --------------------------------------------------------------------- history

/** A player's per-game averages for one season (with one team, or the combined line after a trade). */
export interface SeasonLine {
  /** The year the season ends: 2026 = 2025-26. */
  season: number
  label: string
  team: TeamRef | null
  /** The combined line of a season split between teams. */
  total: boolean
  games: number
  starts: number | null
  minutes: number | null
  points: number | null
  rebounds: number | null
  assists: number | null
  steals: number | null
  blocks: number | null
  turnovers: number | null
  /** 0..100 */
  fgPct: number | null
  tpPct: number | null
  ftPct: number | null
  /** Made and attempted per game. */
  fgm: number | null
  fga: number | null
  tpm: number | null
  tpa: number | null
  ftm: number | null
  fta: number | null
}

export interface CareerSplit {
  /** Newest first. */
  seasons: SeasonLine[]
  career: SeasonLine | null
}

export interface PlayerSeasons {
  regular: CareerSplit
  playoffs: CareerSplit
}

/** Who played for a team in a past season, with their averages there. */
export interface TeamSeason {
  season: number
  label: string
  team: TeamRef
  record: string | null
  players: SimPlayer[]
}

// -------------------------------------------------------------------- backtest

/** Games whose favourite had a chance in [low, high): how often the favourite won. */
export interface CalibrationBin {
  low: number
  high: number
  predicted: number
  actual: number
  games: number
}

export interface MonthScore {
  /** YYYY-MM */
  month: string
  games: number
  accuracy: number
  brier: number
}

export interface Upset {
  gameId: string
  date: string | null
  favorite: TeamRef
  underdog: TeamRef
  chance: number
  favoriteScore: number
  underdogScore: number
}

/** Every game of a season, predicted the day before it was played. */
export interface GameBacktest {
  games: number
  /** How often the favourite won. */
  accuracy: number
  /** Mean squared error of the probabilities; a coin flip scores 0.25. */
  brier: number
  logLoss: number
  homeAccuracy: number
  homeBrier: number
  recordAccuracy: number
  calibration: CalibrationBin[]
  byMonth: MonthScore[]
  upsets: Upset[]
}

export interface Checkpoint {
  /** YYYY-MM-DD */
  date: string
  label: string
  input: SeasonSimInput
}

export interface SeasonOutcome {
  wins: Record<string, number>
  losses: Record<string, number>
  playoffs: string[]
  finalists: string[]
  champion: string | null
}

export interface Backtest {
  season: string
  generated: string
  games: GameBacktest
  checkpoints: Checkpoint[]
  outcome: SeasonOutcome
}

// ---------------------------------------------------------------------- alerts

/** What a browser needs to sign up with Firebase (public settings, no secrets). */
export interface FirebaseWeb {
  apiKey: string
  projectId: string
  messagingSenderId: string
  appId: string
  vapidKey: string
}

export interface AlertsStatus {
  enabled: boolean
  web: FirebaseWeb | null
}

export interface AlertRequest {
  device: string
  topic: string
  on: boolean
}

// ------------------------------------------------- news (from ESPN alone: not in models.py)

export interface NewsStory {
  id: string
  headline: string
  summary: string | null
  /** ISO-8601 UTC */
  published: string
  /** The story on ESPN. */
  url: string
  /** Its picture, at a list's size. */
  image: string | null
  /** The same picture, across the page. */
  photo: string | null
  byline: string | null
  /** Who it's about. */
  teams: TeamRef[]
  players: { id: string; name: string; headshot: string | null }[]
}

/** A trade, a signing, a waiver: one team's side of it, in ESPN's words. */
export interface Move {
  /** League day, YYYYMMDD. */
  day: string
  team: TeamRef
  text: string
  trade: boolean
}

/** A player as "Guess the player" knows them. */
export interface GuessPlayer {
  id: string
  name: string
  headshot: string | null
  team: TeamRef
  conference: string
  /** G, F or C. */
  position: string
  /** Inches. */
  height: number
  age: number
}
